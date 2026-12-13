import type { BuildingDefinition, BuildingKind, Civilization, MatchOptions, NodeKind, Resource, Tech, UnitKind } from './types';
export { UNITS } from './units';
export { TECHS } from './technologies';

export const BUILDINGS: Record<BuildingKind, BuildingDefinition> = {
  dock: { name: 'Dock', description: 'Build on a shoreline. Trains ships and receives food from fishing ships.', size: 3, hp: 1800, cost: { wood: 150 }, buildTime: 35, age: 1, hotkey: 'C', pierceArmor: 7, placement: 'shore' },
  fishTrap: { name: 'Fish Trap', description: 'Built and worked by a fishing ship. Contains 715 food; can reseed for 100 wood.', size: 1, hp: 50, cost: { wood: 100 }, buildTime: 15, age: 2, hotkey: 'F', placement: 'water', builder: 'fishingShip' },
  townCenter: { name: 'Town Center', description: 'Trains villagers, receives resources, and advances to the next age. Garrison villagers to fire arrows.', size: 4, hp: 2400, cost: { wood: 275, stone: 100 }, buildTime: 150, age: 3, population: 5, hotkey: 'T', garrison: 15, attack: 5, range: 6, meleeArmor: 3, pierceArmor: 5 },
  house: { name: 'House', description: 'Provides five population spaces.', size: 2, hp: 550, cost: { wood: 25 }, buildTime: 25, age: 1, population: 5, hotkey: 'H', pierceArmor: 7 },
  barracks: { name: 'Barracks', description: 'Trains and upgrades militia and spearmen. Required for ranges and stables.', size: 3, hp: 1200, cost: { wood: 175 }, buildTime: 50, age: 1, hotkey: 'B', pierceArmor: 7 },
  archery: { name: 'Archery Range', description: 'Trains archers, skirmishers, cavalry archers, and hand cannoneers.', size: 3, hp: 1500, cost: { wood: 175 }, buildTime: 50, age: 2, hotkey: 'A', requires: ['barracks'], pierceArmor: 8 },
  stable: { name: 'Stable', description: 'Trains and upgrades scout cavalry, knights, and camels.', size: 3, hp: 1500, cost: { wood: 175 }, buildTime: 50, age: 2, hotkey: 'S', requires: ['barracks'], pierceArmor: 8 },
  mill: { name: 'Mill', description: 'Food drop-off and farming upgrades. Required to build farms and markets.', size: 2, hp: 600, cost: { wood: 100 }, buildTime: 35, age: 1, hotkey: 'M', pierceArmor: 7 },
  lumberCamp: { name: 'Lumber Camp', description: 'Wood drop-off and woodcutting upgrades.', size: 2, hp: 600, cost: { wood: 100 }, buildTime: 35, age: 1, hotkey: 'L', pierceArmor: 7 },
  miningCamp: { name: 'Mining Camp', description: 'Gold and stone drop-off and mining upgrades.', size: 2, hp: 600, cost: { wood: 100 }, buildTime: 35, age: 1, hotkey: 'N', pierceArmor: 7 },
  farm: { name: 'Farm', description: 'One farmer gathers 175 food, increased by mill upgrades. Can automatically reseed for 60 wood.', size: 3, hp: 480, cost: { wood: 60 }, buildTime: 15, age: 1, hotkey: 'F', requires: ['mill'] },
  tower: { name: 'Watch Tower', description: 'Fires arrows at enemies. Has a minimum range until Murder Holes is researched.', size: 1, hp: 1020, cost: { wood: 50, stone: 125 }, buildTime: 80, age: 2, hotkey: 'W', garrison: 5, attack: 5, range: 8, meleeArmor: 1, pierceArmor: 7 },
  castle: { name: 'Castle', description: 'Strong defensive building. Trains your civilization’s unique unit and trebuchets.', size: 4, hp: 4800, cost: { stone: 650 }, buildTime: 200, age: 3, population: 20, hotkey: 'K', garrison: 20, attack: 11, range: 8, meleeArmor: 8, pierceArmor: 11 },
  blacksmith: { name: 'Blacksmith', description: 'Attack, range, and armor upgrades for your army.', size: 3, hp: 1800, cost: { wood: 150 }, buildTime: 40, age: 2, hotkey: 'I', pierceArmor: 7 },
  market: { name: 'Market', description: 'Buy and sell resources at prices affected by both players’ transactions.', size: 4, hp: 1800, cost: { wood: 175 }, buildTime: 60, age: 2, hotkey: 'Y', requires: ['mill'], pierceArmor: 8 },
  monastery: { name: 'Monastery', description: 'Trains monks. Store relics here to generate gold.', size: 3, hp: 2100, cost: { wood: 175 }, buildTime: 40, age: 3, hotkey: 'O', garrison: 10, pierceArmor: 7 },
  siegeWorkshop: { name: 'Siege Workshop', description: 'Trains rams, mangonels, scorpions, and bombard cannons.', size: 4, hp: 1800, cost: { wood: 200 }, buildTime: 40, age: 3, hotkey: 'J', requires: ['blacksmith'], meleeArmor: 2, pierceArmor: 9 },
  university: { name: 'University', description: 'Researches building, siege, and missile technologies.', size: 4, hp: 2100, cost: { wood: 200 }, buildTime: 60, age: 3, hotkey: 'U', meleeArmor: 2, pierceArmor: 9 },
  palisade: { name: 'Palisade Wall', description: 'A cheap wooden barrier. Drag to place a connected wall.', size: 1, hp: 250, cost: { wood: 2 }, buildTime: 6, age: 1, hotkey: 'P', meleeArmor: 2, pierceArmor: 5 },
  wall: { name: 'Stone Wall', description: 'A strong barrier. Drag to place a connected wall.', size: 1, hp: 1800, cost: { stone: 5 }, buildTime: 8, age: 2, hotkey: 'D', meleeArmor: 8, pierceArmor: 10 },
  gate: { name: 'Gate', description: 'Opens for friendly units. Lock it to block all passage.', size: 2, hp: 2750, cost: { stone: 30 }, buildTime: 70, age: 2, hotkey: 'G', meleeArmor: 6, pierceArmor: 6 },
  wonder: { name: 'Wonder', description: 'In Standard victory mode, defend a completed Wonder for 200 years (1,000 game seconds) to win.', size: 5, hp: 4800, cost: { wood: 1000, gold: 1000, stone: 1000 }, buildTime: 3500, age: 4, hotkey: 'R', meleeArmor: 3, pierceArmor: 10 },
};
export const AGE_NAMES = ['Dark Age', 'Feudal Age', 'Castle Age', 'Imperial Age'];
export const NODE_NAMES: Record<NodeKind, string> = { tree: 'Tree', berries: 'Berry Bush', gold: 'Gold Mine', stone: 'Stone Mine', sheep: 'Sheep', boar: 'Wild Boar', deer: 'Deer', relic: 'Relic', shoreFish: 'Shore Fish', deepFish: 'Deep Fish' };
export const RESOURCE_NAMES: Record<Resource, string> = { food: 'Food', wood: 'Wood', gold: 'Gold', stone: 'Stone' };
export const STARTING_RESOURCES = { food: 200, wood: 200, gold: 100, stone: 200 };
export const MAX_POPULATION = 200;
export const DEFAULT_OPTIONS: MatchOptions = { start: 'standard', map: 'arabia', civilization: 'britons', enemyCivilization: 'franks', populationLimit: 200, victory: 'conquest' };
export const AGE_BUILDINGS: Record<number, BuildingKind[]> = { 1: ['mill', 'lumberCamp', 'miningCamp', 'barracks', 'dock'], 2: ['market', 'blacksmith', 'archery', 'stable'], 3: ['monastery', 'university', 'siegeWorkshop'] };
export const CIVILIZATIONS: Record<Civilization, { name: string; description: string; unique: UnitKind; unavailable: Tech[]; unavailableUnits: UnitKind[] }> = {
  britons: { name: 'Britons', description: 'Shepherds work 25% faster. Foot archers gain range in Castle and Imperial Age. Ranges work 20% faster. Town Centers cost half wood from Castle Age.', unique: 'longbowman', unavailable: ['paladin', 'hussar', 'bloodlines', 'heavyCamel', 'heavyCavalryArcher', 'blastFurnace', 'plateBardingArmor', 'thumbRing', 'siegeOnager', 'eliteCannonGalleon'], unavailableUnits: ['camel', 'handCannoneer', 'bombardCannon'] },
  franks: { name: 'Franks', description: 'Knight line has 20% more HP and +2 vision. Castles cost 25% less stone. Farm upgrades are free.', unique: 'throwingAxeman', unavailable: ['arbalester', 'hussar', 'bloodlines', 'heavyCamel', 'heavyCavalryArcher', 'bracer', 'ringArcherArmor', 'thumbRing', 'siegeRam', 'siegeOnager', 'eliteCannonGalleon', 'shipwright'], unavailableUnits: ['camel'] },
  byzantines: { name: 'Byzantines', description: 'Buildings have 10/20/30/40% more HP by age. Spears, skirmishers, and camels cost 25% less. Imperial Age costs 33% less. Monks heal 50% faster. Fire ships attack 25% faster.', unique: 'cataphract', unavailable: ['bloodlines', 'blastFurnace', 'heavyScorpion', 'siegeOnager'], unavailableUnits: [] },
};
