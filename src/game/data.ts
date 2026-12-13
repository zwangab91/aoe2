import type { BuildingDefinition, BuildingKind, NodeKind, Resource, Tech, TechDefinition, UnitDefinition, UnitKind } from './types';

export const UNITS: Record<UnitKind, UnitDefinition> = {
  villager: { name: 'Villager', description: 'The heart of your settlement. Gathers resources and constructs buildings.', hp: 40, attack: 3, range: 0.85, speed: 1.55, armor: 0, cooldown: 1.6, cost: { food: 50 }, trainTime: 12, age: 1, building: 'townCenter', hotkey: 'V' },
  spearman: { name: 'Spearman', description: 'Reliable infantry. Deals triple damage to mounted units.', hp: 70, attack: 8, range: 1.25, speed: 1.65, armor: 1, cooldown: 1.4, cost: { food: 60, wood: 25 }, trainTime: 15, age: 1, building: 'barracks', hotkey: 'Q' },
  archer: { name: 'Archer', description: 'Ranged infantry. Supports your front line from a safe distance.', hp: 40, attack: 7, range: 5.5, speed: 1.6, armor: 0, cooldown: 1.6, cost: { wood: 40, gold: 25 }, trainTime: 17, age: 2, building: 'archery', hotkey: 'Q' },
  scout: { name: 'Scout', description: 'Fast cavalry with extended vision. Explore the valley and find your enemy.', hp: 70, attack: 6, range: 1, speed: 2.8, armor: 1, cooldown: 1.5, cost: { food: 80 }, trainTime: 18, age: 1, building: 'stable', hotkey: 'Q' },
  knight: { name: 'Knight', description: 'Armored cavalry. Powerful against archers and isolated infantry.', hp: 155, attack: 16, range: 1.1, speed: 2.25, armor: 3, cooldown: 1.5, cost: { food: 90, gold: 65 }, trainTime: 24, age: 3, building: 'stable', hotkey: 'W' },
  ram: { name: 'Battering ram', description: 'Slow siege engine. Deals six times its damage to buildings.', hp: 240, attack: 12, range: 1.25, speed: 0.85, armor: 5, cooldown: 2.6, cost: { wood: 160, gold: 70 }, trainTime: 28, age: 3, building: 'castle', hotkey: 'Q' },
};

export const BUILDINGS: Record<BuildingKind, BuildingDefinition> = {
  townCenter: { name: 'Town center', description: 'Your settlement’s heart. Trains villagers, receives resources, and advances your age.', size: 4, hp: 1800, cost: { wood: 275, stone: 100 }, buildTime: 65, age: 3, population: 10, hotkey: 'T' },
  house: { name: 'House', description: 'Provides room for five more people.', size: 2, hp: 450, cost: { wood: 35 }, buildTime: 12, age: 1, population: 5, hotkey: 'H' },
  barracks: { name: 'Barracks', description: 'Train spearmen to protect your settlement.', size: 3, hp: 1000, cost: { wood: 150 }, buildTime: 30, age: 1, hotkey: 'B' },
  archery: { name: 'Archery range', description: 'Train archers to support your army.', size: 3, hp: 900, cost: { wood: 150 }, buildTime: 30, age: 2, hotkey: 'A' },
  stable: { name: 'Stable', description: 'Train swift scouts and armored knights.', size: 3, hp: 1000, cost: { wood: 175 }, buildTime: 32, age: 2, hotkey: 'S' },
  mill: { name: 'Mill', description: 'A nearby drop-off for food gathered from berries and farms.', size: 2, hp: 600, cost: { wood: 75 }, buildTime: 20, age: 1, hotkey: 'M' },
  lumberCamp: { name: 'Lumber camp', description: 'A nearby drop-off for wood. Build one beside a forest.', size: 2, hp: 600, cost: { wood: 75 }, buildTime: 20, age: 1, hotkey: 'L' },
  miningCamp: { name: 'Mining camp', description: 'A nearby drop-off for gold and stone.', size: 2, hp: 600, cost: { wood: 75 }, buildTime: 20, age: 1, hotkey: 'N' },
  farm: { name: 'Farm', description: 'Provides 650 food. Assign a villager to work it.', size: 2, hp: 200, cost: { wood: 60 }, buildTime: 10, age: 1, hotkey: 'F' },
  tower: { name: 'Watchtower', description: 'Defensive tower. Automatically fires on nearby enemies.', size: 2, hp: 1100, cost: { wood: 75, stone: 125 }, buildTime: 45, age: 2, hotkey: 'W' },
  castle: { name: 'Keep', description: 'A formidable stronghold. Defends your land and produces siege engines.', size: 4, hp: 2600, cost: { stone: 450, wood: 150 }, buildTime: 80, age: 3, population: 10, hotkey: 'K' },
  blacksmith: { name: 'Blacksmith', description: 'Research upgrades for your economy and army.', size: 2, hp: 800, cost: { wood: 150 }, buildTime: 25, age: 2, hotkey: 'I' },
};

export const TECHS: Record<Tech, TechDefinition> = {
  feudal: { name: 'Feudal Age', description: 'Unlock archers, stables, towers, and the blacksmith.', cost: { food: 350 }, time: 35, age: 1, building: 'townCenter' },
  castleAge: { name: 'Castle Age', description: 'Unlock knights, keeps, siege engines, and additional town centers.', cost: { food: 600, gold: 250 }, time: 50, age: 2, building: 'townCenter' },
  forging: { name: 'Forging', description: '+3 melee attack for all military units.', cost: { food: 100, gold: 75 }, time: 22, age: 2, building: 'blacksmith' },
  fletching: { name: 'Fletching', description: '+2 attack and +1 range for archers and defensive buildings.', cost: { food: 100, gold: 75 }, time: 22, age: 2, building: 'blacksmith' },
  wheelbarrow: { name: 'Wheelbarrow', description: 'Villagers move 20% faster and carry twice as many resources.', cost: { food: 100, wood: 100 }, time: 25, age: 2, building: 'blacksmith' },
};

export const AGE_NAMES = ['Dark Age', 'Feudal Age', 'Castle Age'];
export const NODE_NAMES: Record<NodeKind, string> = { tree: 'Woodland', berries: 'Berry bushes', gold: 'Gold deposit', stone: 'Stone quarry' };
export const RESOURCE_NAMES: Record<Resource, string> = { food: 'Food', wood: 'Wood', gold: 'Gold', stone: 'Stone' };
export const STARTING_RESOURCES = { food: 250, wood: 325, gold: 100, stone: 175 };
export const MAX_POPULATION = 100;
