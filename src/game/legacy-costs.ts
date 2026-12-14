import type { Cost, Tech, UnitKind } from './types';

// Prices in schema 6, before the DE land-data migration.
export const LEGACY_LAND_UNIT_COSTS: Partial<Record<UnitKind, Cost>> = {
  "militia": {
    "food": 60,
    "gold": 20
  },
  "manAtArms": {
    "food": 60,
    "gold": 20
  },
  "longSwordsman": {
    "food": 60,
    "gold": 20
  },
  "twoHandedSwordsman": {
    "food": 60,
    "gold": 20
  },
  "champion": {
    "food": 60,
    "gold": 20
  }
};
export const LEGACY_LAND_TECH_COSTS: Partial<Record<Tech, Cost>> = {
  "townPatrol": {
    "food": 300,
    "gold": 200
  },
  "goldShaftMining": {
    "food": 200,
    "wood": 150
  },
  "stoneShaftMining": {
    "food": 200,
    "wood": 150
  },
  "longSwordsman": {
    "food": 200,
    "gold": 65
  },
  "twoHandedSwordsman": {
    "food": 300,
    "gold": 100
  },
  "champion": {
    "food": 750,
    "gold": 350
  },
  "pikeman": {
    "food": 215,
    "gold": 90
  },
  "crossbowman": {
    "food": 125,
    "gold": 75
  },
  "arbalester": {
    "food": 350,
    "gold": 300
  },
  "heavyScorpion": {
    "food": 1000,
    "wood": 1100
  },
  "sanctity": {
    "gold": 120
  },
  "faith": {
    "food": 750,
    "gold": 1000
  },
  "herbalMedicine": {
    "gold": 350
  },
  "eliteThrowingAxeman": {
    "food": 1000,
    "gold": 850
  },
  "eliteCataphract": {
    "food": 1600,
    "gold": 800
  },
  "logistica": {
    "food": 1000,
    "gold": 600
  },
  "sappers": {
    "food": 400,
    "gold": 200
  },
  "treadmillCrane": {
    "food": 300,
    "wood": 200
  }
};
