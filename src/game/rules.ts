import { unitCharge } from './naval-fire';
import { AGE_BUILDINGS, AGE_NAMES, BUILDINGS, CIVILIZATIONS, TECHS, UNITS } from './data';
import { HORSE_COMBAT } from './nomad';
import { BUILDING_AGES } from './building-ages';
import { BUILDING_COMBAT, BUILDING_COMBAT_UPGRADES, PACKED_TREBUCHET, UNIT_COMBAT } from './combat-classes';
import type { CombatProfile } from './combat-classes';
import { UNIT_WEAPONS } from './ranged-data';
import { GARRISON_PROFILES, HERBAL_MEDICINE_MULTIPLIER, VILLAGER_GARRISON_DPS } from './garrison-data';
import type { GarrisonProfile, GarrisonProfileKey } from './garrison-data';
import type { Building, BuildingKind, Cost, Entity, GameState, Owner, Player, ResourceNode, Tech, Unit, UnitKind } from './types';

const has = (p: Player, t: Tech) => p.techs.includes(t);
const count = (p: Player, ...techs: Tech[]) => techs.reduce((n, t) => n + Number(has(p, t)), 0);
export const isMonk = (kind: UnitKind) => UNITS[kind].class === 'monk';
export const tributeRate = (player: Player) => has(player, 'banking') ? 0 : has(player, 'coinage') ? .2 : .3;
/** The non-stacking, both-player Atheism timer policy is scoped in de-huns-reference.json. */
export const standardVictoryDuration = (state: GameState) => 1000 + (Object.values(state.players).some(p => has(p, 'atheism')) ? 500 : 0);
export const relicGoldRate = (state: GameState, owner: Owner) => .5 * (state.players[owner].civilization === 'aztecs' ? 1.33 : 1) * (has(state.players[owner === 1 ? 2 : 1], 'atheism') ? .5 : 1);
export const isMounted = (kind: UnitKind) => kind === 'missionary' || ['cavalry', 'camel', 'cavalryArcher'].includes(UNITS[kind].class);
export const isGunpowder = (kind: UnitKind) => ['handCannoneer', 'bombardCannon', 'cannonGalleon', 'conquistador'].includes(UNITS[kind].base ?? kind);
/** Native class 36; mounted gunpowder belongs to class 23. */
export const isMountedArcher = (kind: UnitKind) => UNITS[kind].class === 'cavalryArcher' && !isGunpowder(kind);
export const isInfantry = (kind: UnitKind) => ['infantry', 'spearman'].includes(UNITS[kind].class);
export const isShip = (kind: UnitKind) => UNITS[kind].domain === 'water';
export const isRam = (kind: UnitKind) => (UNITS[kind].base ?? kind) === 'ram';
export const isLandCarrier = (kind: UnitKind) => isRam(kind) || kind === 'siegeTower';
export const isMechanical = (kind: UnitKind) => isShip(kind) || UNITS[kind].class === 'siege' || kind === 'tradeCart';
export const cargoCapacity = (kind: UnitKind, _p: Player) => UNITS[kind].cargo ?? 0;
export const garrisonCapacity = (kind: BuildingKind, p: Player) => (BUILDINGS[kind].garrison ?? 0) + (p.civilization === 'teutons' ? kind === 'townCenter' ? 10 : kind === 'tower' || kind === 'bombardTower' ? 5 : 0 : 0);
export const healingRange = (p: Player) => p.civilization === 'teutons' ? 8 : 4;
/** Share the passenger whitelist with save validation. Mounted and mechanical units cannot board a tower. */
export const canCarryKind = (passenger: UnitKind, carrier: UnitKind) => carrier === 'transportShip' ? !isShip(passenger)
  : carrier === 'siegeTower' ? !isMounted(passenger) && (['villager', 'infantry', 'spearman', 'archer', 'skirmisher', 'monk', 'king'].includes(UNITS[passenger].class) || passenger === 'petard')
  : isRam(carrier) && isInfantry(passenger);
export const canBoard = (passenger: Unit, carrier: Unit) => passenger.id !== carrier.id && passenger.owner === carrier.owner && !passenger.garrisonedIn && !carrier.garrisonedIn && !passenger.cargo.length && canCarryKind(passenger.kind, carrier.kind);
export const isGate = (kind: BuildingKind) => kind === 'gate' || kind === 'palisadeGate';
export const isAnimalCarcass = (node: Pick<ResourceNode, 'kind' | 'hp'>) => ['sheep', 'boar', 'deer'].includes(node.kind) && (node.hp ?? 1) <= 0;
export function canGarrisonKind(unit: UnitKind, building: BuildingKind): boolean {
  const unitClass = UNITS[unit].class;
  return ['townCenter', 'tower', 'bombardTower', 'castle', 'monastery'].includes(building) && !['animal', 'siege', 'ship', 'trade'].includes(unitClass)
    && (!isMounted(unit) || building === 'castle' || isMonk(unit) && building === 'monastery') && (building !== 'monastery' || isMonk(unit));
}
export function garrisonProfile(kind: BuildingKind, p: Player): GarrisonProfile | undefined {
  const key = kind === 'tower' ? has(p, 'keep') ? 'keep' : has(p, 'guardTower') ? 'guardTower' : 'tower' : kind;
  const original = GARRISON_PROFILES[key as GarrisonProfileKey];
  if (!original) return;
  const profile = { ...original };
  if (kind === 'tower' && has(p, 'yasama')) { profile.base += 2; profile.max += 2; }
  if (has(p, 'stronghold') && (kind === 'castle' || kind === 'tower')) profile.reload *= .75;
  // Older DE capacity effects; native current-build arrow thresholds remain unvalidated.
  if (p.civilization === 'teutons') profile.max += kind === 'townCenter' ? 5 : kind === 'tower' || kind === 'bombardTower' ? 4 : 0;
  return profile;
}
export const garrisonHealRate = (kind: BuildingKind, p: Player) => (garrisonProfile(kind, p)?.heal ?? 0) * (has(p, 'herbalMedicine') ? HERBAL_MEDICINE_MULTIPLIER : 1);
export const trebuchetSetupTime = (p: Player) => has(p, 'kataparuto') ? 1.25 : 5;

/** The DPS formula/caps have older mechanics evidence, not current-DE captures. */
export function buildingVolley(building: Building, state: GameState): number {
  const p = state.players[building.owner], profile = garrisonProfile(building.kind, p);
  if (!profile?.max || building.hp <= 0 || building.progress < 1) return 0;
  const attack = buildingStats(building.kind, p).attack;
  if (!attack || !profile.reload) return 0;
  const ids = new Set(building.garrison);
  let contribution = 0;
  for (const u of state.units) {
    if (!ids.has(u.id) || u.hp <= 0 || u.owner !== building.owner || u.garrisonedIn !== building.id || !canGarrisonKind(u.kind, building.kind)) continue;
    if (building.kind === 'bombardTower' && u.kind !== 'handCannoneer') continue;
    const stats = unitStats(u.kind, state.players[u.owner], u);
    const crenellations = building.kind === 'castle' && has(p, 'crenellations') && isInfantry(u.kind);
    // Older attribute 130 is -2.5: fixed firepower, independent of infantry attack upgrades.
    contribution += u.kind === 'villager' || crenellations ? VILLAGER_GARRISON_DPS : stats.damageType === 'pierce' ? stats.attack / stats.cooldown : 0;
  }
  const ratio = contribution / (attack / profile.reload);
  const extra = Math.floor(Math.max(0, ratio - (building.kind === 'bombardTower' ? 1 : 0)) + 1e-9);
  return Math.min(profile.max, profile.base + extra);
}
export function technologyUpgrades(tech: Tech) {
  const d = TECHS[tech];
  return [...(d.upgradeFrom && d.upgradeTo ? [{ from: d.upgradeFrom, to: d.upgradeTo }] : []), ...(d.upgrades ?? [])];
}
/** Start with the actual unit, so converted advanced units never downgrade. */
export function upgradedUnit(kind: UnitKind, p: Player): UnitKind {
  let current = kind;
  for (let i = 0; i < 6; i++) {
    const next = p.techs.flatMap(technologyUpgrades).find(pair => pair.from === current && !CIVILIZATIONS[p.civilization].unavailableUnits.includes(pair.to));
    if (!next) break;
    current = next.to;
  }
  return current;
}
export const resolvedUnit = (kind: UnitKind, p: Player) => upgradedUnit(UNITS[kind].base ?? kind, p);
export function unitStats(kind: UnitKind, p: Player, unit?: Pick<Unit, 'cargo' | 'packed' | 'militaryKills'>) {
  const d = UNITS[kind], s = { ...d, ...(unit?.packed ? d.packedStats : {}), accuracy: UNIT_WEAPONS[kind]?.accuracy ?? 100, minRange: UNIT_WEAPONS[kind]?.minRange ?? d.minRange };
  const melee = isInfantry(kind) || ['cavalry', 'camel'].includes(d.class) || (d.base ?? kind) === 'hulk';
  const arrows = ['archer', 'skirmisher', 'cavalryArcher'].includes(d.class) && !isGunpowder(kind) || ['galley', 'longship'].includes(d.base ?? kind);
  if (melee) s.attack += count(p, 'forging', 'ironCasting') + Number(has(p, 'blastFurnace')) * 2;
  if (isInfantry(kind) && has(p, 'garlandWars')) s.attack += 4;
  if (has(p, 'bogsveigar') && ['archer', 'longship'].includes(d.base ?? kind)) s.attack++;
  if (isInfantry(kind) && p.civilization === 'vikings' && p.age >= 2) s.hp = Math.round(s.hp * 1.2);
  if ((d.base ?? kind) === 'jaguarWarrior') s.attack += unit?.militaryKills ?? 0;
  if (arrows) {
    const n = count(p, 'fletching', 'bodkinArrow', 'bracer');
    s.attack += n + Number(has(p, 'chemistry')); s.range += n;
  }
  let armor: Tech[] = [];
  if (isInfantry(kind)) armor = ['scaleMailArmor', 'chainMailArmor', 'plateMailArmor'];
  else if (['archer', 'skirmisher', 'cavalryArcher'].includes(d.class)) armor = ['paddedArcherArmor', 'leatherArcherArmor', 'ringArcherArmor'];
  else if (isMounted(kind)) armor = ['scaleBardingArmor', 'chainBardingArmor', 'plateBardingArmor'];
  s.armor += count(p, ...armor); s.pierceArmor += count(p, ...armor) + Number(armor.length > 0 && has(p, armor[2]));
  if (isMountedArcher(kind) && has(p, 'parthianTactics')) { s.armor++; s.pierceArmor += 2; }
  // Current DE help broadens the old Barracks/Stable-only list to infantry and mounted units.
  if (p.civilization === 'teutons' && (isInfantry(kind) || isMounted(kind))) s.armor += Math.max(0, p.age - 2);
  if (has(p, 'ironclad') && d.class === 'siege' && kind !== 'petard') s.armor += 4;
  if (kind === 'villager') {
    if (has(p, 'loom')) { s.hp += 15; s.armor++; s.pierceArmor += 2; }
    if (has(p, 'supremacy')) { s.hp += 40; s.attack += 6; s.armor += 2; s.pierceArmor += 2; }
    s.speed *= 1.1 ** count(p, 'wheelbarrow', 'handCart');
  }
  if (isMounted(kind)) {
    // The pinned Mongol effects multiply base HP, then add Bloodlines.
    if (p.civilization === 'mongols' && p.age >= 3 && ['scout', 'steppeLancer'].includes(d.base ?? kind)) s.hp = Math.round(s.hp * (p.age === 3 ? 1.2 : 1.3));
    if (has(p, 'bloodlines')) s.hp += 20;
    if (has(p, 'husbandry')) s.speed *= 1.1;
  }
  if (isInfantry(kind) && has(p, 'squires')) s.speed *= 1.1;
  // DE 188329 scales this bonus by age; the older constant 15% is obsolete.
  if (isInfantry(kind) && p.civilization === 'celts') s.speed *= 1 + .05 * p.age;
  // The older extracted effects target Workshop siege and unpacked Trebuchets.
  if (p.civilization === 'celts' && (d.building === 'siegeWorkshop' || kind === 'trebuchet' && !unit?.packed)) s.cooldown *= .8;
  if (p.civilization === 'japanese' && isInfantry(kind) && p.age >= 2) s.cooldown *= .75;
  if (p.civilization === 'mongols' && isMountedArcher(kind)) s.cooldown *= .8;
  if (has(p, 'drill') && d.building === 'siegeWorkshop') s.speed *= 1.5;
  if (kind === 'trebuchet' && has(p, 'kataparuto')) s.cooldown *= .75;
  if (p.civilization === 'japanese') {
    if (kind === 'fishingShip') s.hp *= 2;
    if ((d.base ?? kind) === 'galley') s.vision = (d.vision ?? 7) + 4;
  }
  if (has(p, 'furorCeltica') && d.building === 'siegeWorkshop') s.hp = Math.round(s.hp * 1.4);
  if (['militia', 'varangianGuard'].includes(d.base ?? kind) && has(p, 'gambesons')) s.pierceArmor++;
  // DE 185872 researched blast fields; native contact geometry remains provisional.
  if (['cataphract', 'varangianGuard'].includes(d.base ?? kind) && has(p, 'logistica')) s.splash = .5;
  if (kind === 'scout' && p.age >= 2) { s.attack += 2; s.speed = 1.55 * (has(p, 'husbandry') ? 1.1 : 1); }
  if ((d.base ?? kind) === 'scout') s.vision = (d.vision ?? 4) + 2 * (p.age - 1) + (p.civilization === 'mongols' ? 2 : 0);
  // Older extracted age effects; current native modifiers remain an audit item.
  if (kind === 'eagleScout') {
    if (p.age >= 2) s.vision = (d.vision ?? 5) + 1;
    if (p.age >= 3) s.attack += 3;
  }
  if (d.class === 'skirmisher' && has(p, 'atlatl')) { s.attack++; s.range++; s.vision = (s.vision ?? 6) + 1; }
  if (p.civilization === 'franks') {
    if (isMounted(kind) && !isMonk(kind) && p.age >= 2) s.hp = Math.round(s.hp * 1.2);
    if ((d.base ?? kind) === 'knight') s.vision = (d.vision ?? 6) + 2;
  }
  if (p.civilization === 'britons' && d.class === 'archer' && kind !== 'handCannoneer') s.range += Number(p.age >= 3) + Number(p.age >= 4);
  if (has(p, 'yeomen') && ['archer', 'skirmisher'].includes(d.class) && kind !== 'handCannoneer') s.range++;
  if (has(p, 'cranequins') && (d.base ?? kind) === 'mountedCrossbowman') s.range++;
  if (has(p, 'thumbRing') && arrows && !isShip(kind)) {
    s.accuracy = 100;
    if (d.class !== 'skirmisher') s.cooldown *= d.class === 'cavalryArcher' && (d.base ?? kind) !== 'mangudai' ? .9 : .85;
  }
  if (isShip(kind)) { s.pierceArmor += count(p, 'careening', 'dryDock'); s.speed *= 1.1 ** count(p, 'clinkerConstruction', 'carvelHull'); }
  if (kind === 'trebuchet' && p.civilization === 'huns') s.accuracy = Math.min(100, s.accuracy + 35);
  if (kind === 'trebuchet' && has(p, 'warwolf')) { s.splash = .5; s.accuracy = 100; }
  if (has(p, 'greekFire')) {
    if ((d.base ?? kind) === 'fireGalley') s.range++;
    if (kind === 'dromon') s.splash = (d.splash ?? 0) + .2;
  }
  if (['dromon', 'catapultGalleon'].includes(kind) && has(p, 'chemistry')) s.attack++;
  if (p.civilization === 'byzantines' && (d.base ?? kind) === 'fireGalley') s.cooldown /= 1.25;
  // The older Spanish effect targets Hand Cannoneers/cannons, not Conquistadors.
  if (p.civilization === 'spanish' && ['handCannoneer', 'bombardCannon', 'cannonGalleon'].includes(d.base ?? kind)) s.cooldown *= .85;
  if (['tradeCog', 'tradeCart'].includes(kind) && has(p, 'caravan')) s.speed *= 1.5;
  if (has(p, 'siegeEngineers') && (d.class === 'siege' && d.range > 2 || ['dromon', 'catapultGalleon'].includes(kind))) s.range++;
  if (['dromon', 'catapultGalleon'].includes(kind) && has(p, 'siegeEngineers')) s.vision = (s.vision ?? 14) + 1;
  if (isMonk(kind)) { s.hp += has(p, 'sanctity') ? 15 : 0; s.speed *= has(p, 'fervor') ? 1.15 : 1; s.range += has(p, 'blockPrinting') ? 3 : 0; }
  if (isMonk(kind) && p.civilization === 'aztecs') s.hp += 5 * p.techs.filter(t => TECHS[t].building === 'monastery').length;
  if (kind === 'missionary' && has(p, 'inquisition')) { s.range++; s.vision = (s.vision ?? 9) + 1; }
  if (isRam(kind)) s.speed += (unit?.cargo.length ?? 0) * .05;
  return s;
}
export function buildingStats(kind: BuildingKind, p: Player) {
  const d = BUILDINGS[kind], n = ['wall','gate','palisade','palisadeGate','farm','fishTrap'].includes(kind) ? 0 : count(p, 'masonry', 'architecture'), arrows = count(p, 'fletching', 'bodkinArrow', 'bracer');
  const bonuses = { ...d.bonuses };
  let hp = d.hp, attack = d.attack ?? 0, armor = d.meleeArmor ?? 0, pierceArmor = d.pierceArmor ?? 0;
  const age = BUILDING_AGES[kind]?.[p.age - 1];
  if (age) [hp, armor, pierceArmor] = age;
  if (kind === 'tower') { if (has(p, 'keep')) { hp = 2250; attack = 8; armor = 3; pierceArmor = 9; } else if (has(p, 'guardTower')) { hp = 1500; attack = 7; armor = 2; pierceArmor = 8; } if (has(p, 'yeomen')) attack += 2; }
  if (kind === 'tower' && has(p, 'arrowslits')) attack += has(p, 'keep') ? 3 : has(p, 'guardTower') ? 2 : 1;
  if (kind === 'tower') bonuses.ship = has(p, 'keep') ? 8 : has(p, 'guardTower') ? 7 : 5;
  // Heated Shot changes the ship attack class, before target armor. It does
  // not multiply total damage or create a ship attack class on Town Centers.
  if (has(p, 'heatedShot') && bonuses.ship !== undefined) {
    if (kind === 'tower' || kind === 'bombardTower') bonuses.ship = Math.floor(bonuses.ship * 2.25);
    else if (kind === 'castle') bonuses.ship += 4;
  }
  if (kind === 'wall' && has(p,'fortifiedWall')) { hp = 3000; armor = 12; pierceArmor = 12; }
  if (kind === 'gate' && has(p,'fortifiedWall')) hp = 4000;
  hp *= 1.1 ** n * (p.civilization === 'byzantines' ? 1 + p.age * .1 : 1);
  if (kind === 'castle' && has(p,'hoardings')) hp += 1000;
  const vision = d.vision ?? (kind === 'townCenter' || kind === 'castle' ? 8 : 6);
  return { hp: Math.round(hp), bonuses, splash: kind === 'bombardTower' && has(p, 'greekFire') ? .5 : 0, attack: attack ? attack + (kind === 'bombardTower' ? 0 : arrows + Number(has(p, 'chemistry'))) : 0,
    range: attack ? (d.range ?? 0) + (kind === 'townCenter' ? 0 : arrows) + (kind === 'castle' && has(p, 'crenellations') ? 3 : 0) : 0, armor: armor + n, pierceArmor: pierceArmor + n, bonusArmor: n * 3,
    vision: vision + (kind === 'outpost' ? (p.age-1)*2 : 0) + (attack ? arrows : 0) + 4 * count(p, 'townWatch', 'townPatrol') + (kind === 'castle' && has(p, 'crenellations') ? 3 : 0) };
}
export const buildingLevel = (kind: BuildingKind, p: Player) => kind === 'tower' ? has(p,'keep') ? 2 : Number(has(p,'guardTower')) : ['wall','gate'].includes(kind) ? Number(has(p,'fortifiedWall')) : 0;
export const buildingName = (kind: BuildingKind, p: Player) => kind === 'tower' ? ['Watch Tower','Guard Tower','Keep'][buildingLevel(kind,p)] : ['wall','gate'].includes(kind) && has(p,'fortifiedWall') ? kind === 'wall' ? 'Fortified Wall' : 'Fortified Gate' : BUILDINGS[kind].name;
export function buildingRequirement(kind: BuildingKind, owner: Owner, state: GameState): string | null {
  const d = BUILDINGS[kind], p = state.players[owner];
  if (kind === 'townCenter' && state.options.mode === 'suddenDeath') return 'Additional Town Centers cannot be built in Sudden Death.';
  if (CIVILIZATIONS[p.civilization].unavailableBuildings?.includes(kind)) return 'Unavailable to this civilization.';
  if (d.requiresTechs?.some(t => CIVILIZATIONS[p.civilization].unavailable.includes(t))) return 'Unavailable to this civilization.';
  const firstTown = kind === 'townCenter' && !state.buildings.some(b => b.owner === owner && b.kind === 'townCenter' && b.hp > 0);
  if (p.age < d.age && !firstTown) return 'Requires ' + AGE_NAMES[d.age-1] + '.';
  const missingTech = d.requiresTechs?.find(t => !has(p,t)); if (missingTech) return 'Requires ' + TECHS[missingTech].name + '.';
  const missing = d.requires?.find(k => !state.buildings.some(b => b.owner === owner && b.kind === k && b.hp > 0 && b.progress === 1));
  return missing ? 'Requires ' + BUILDINGS[missing].name + '.' : null;
}
export function adjustedCost(type: 'unit' | 'building' | 'tech', kind: UnitKind | BuildingKind | Tech, p: Player): Cost {
  const cost = { ...(type === 'unit' ? UNITS[kind as UnitKind].cost : type === 'building' ? BUILDINGS[kind as BuildingKind].cost : TECHS[kind as Tech].cost) };
  let factor = 1;
  if (type === 'unit' && p.civilization === 'goths' && isInfantry(kind as UnitKind)) factor = (90 - p.age * 5) / 100;
  if (type === 'unit' && p.civilization === 'huns' && isMountedArcher(kind as UnitKind)) factor = p.age >= 4 ? .8 : p.age >= 3 ? .9 : 1;
  if (type === 'unit' && p.civilization === 'byzantines' && ['spearman', 'skirmisher', 'camel'].includes(UNITS[kind as UnitKind].class)) factor = .75;
  if (type === 'tech' && p.civilization === 'byzantines' && kind === 'imperialAge') factor = .67;
  const vikingWarship = type === 'unit' && p.civilization === 'vikings' && isShip(kind as UnitKind) && UNITS[kind as UnitKind].attack > 0;
  if (vikingWarship && p.age >= 2) factor = 1 - .05 * p.age;
  for (const key of Object.keys(cost) as (keyof Cost)[]) cost[key] = (vikingWarship ? Math.round : Math.floor)(cost[key]! * factor);
  if (type === 'building' && p.civilization === 'franks' && kind === 'castle') cost.stone = Math.floor(cost.stone! * (p.age >= 4 ? .75 : .85));
  if (type === 'building' && p.civilization === 'britons' && p.age >= 3 && kind === 'townCenter') cost.wood = Math.floor(cost.wood! * .5);
  if (type === 'building' && p.civilization === 'japanese' && ['mill', 'lumberCamp', 'miningCamp'].includes(kind)) cost.wood = Math.floor(cost.wood! * .5);
  if (type === 'building' && p.civilization === 'teutons' && kind === 'farm') cost.wood = Math.floor(cost.wood! * .6);
  if (type === 'building' && p.civilization === 'vikings' && kind === 'dock') cost.wood = Math.round(cost.wood! * .85);
  if (type === 'tech' && p.civilization === 'spanish' && TECHS[kind as Tech].building === 'blacksmith' && cost.gold !== undefined) cost.gold = 0;
  if (type === 'unit' && isShip(kind as UnitKind) && has(p, 'shipwright') && cost.wood) cost.wood = Math.floor(cost.wood * .8);
  if (type === 'unit' && (UNITS[kind as UnitKind].base ?? kind) === 'mountedCrossbowman' && has(p, 'ordonnanceCompanies') && cost.gold) cost.gold = Math.floor(cost.gold * .6);
  return cost;
}
export function productionRate(building: BuildingKind, p: Player, type: 'unit' | 'tech', kind?: UnitKind) {
  let rate = p.civilization === 'britons' && building === 'archery' ? 1.1 : 1;
  if (building === 'barracks') {
    if (p.civilization === 'goths') rate *= 1.2;
    if (has(p, 'perfusion')) rate *= 2;
  }
  if (p.civilization === 'celts' && building === 'siegeWorkshop') rate *= 1.2;
  if (p.civilization === 'huns' && building === 'stable') rate *= 1.2;
  if (building === 'stable' && has(p, 'chivalry')) rate *= 1.4;
  if (type === 'unit') {
    if (p.civilization === 'aztecs' && kind && UNITS[kind].attack > 0 && kind !== 'villager' && !UNITS[kind].scenarioOnly) rate *= 1.15;
    if (kind === 'eagleScout' && p.age >= 3) rate /= .7;
    if (['barracks', 'archery', 'stable', 'castle'].includes(building) && has(p, 'conscription')) rate *= 1.33;
    if (kind && isShip(kind) && has(p, 'shipwright')) rate *= 1.5;
  }
  return rate;
}
export const researchTime = (tech: Tech, p: Player) => (tech === 'loom' && p.civilization === 'goths' ? 1 : TECHS[tech].time) / productionRate(TECHS[tech].building, p, 'tech');
export const populationBonus = (p: Player) => p.civilization === 'goths' && p.age === 4 ? 10 : 0;
export const unitHasProducer = (kind: UnitKind, building: BuildingKind) => UNITS[kind].building === building || !!UNITS[kind].additionalBuildings?.[building];
/** Production storage does not grant outside units admission to military buildings. */
export const canHoldProduction = (building: BuildingKind) => !!BUILDINGS[building].garrison && Object.values(UNITS).some(d => !d.scenarioOnly && (d.building === building || d.additionalBuildings?.[building]));
export function constructionRate(kind: BuildingKind, p: Player, builder: UnitKind = 'villager') {
  if (builder !== 'villager') return 1;
  const spanish = p.civilization === 'spanish' && !(kind === 'townCenter' && p.nomadOpening?.settled === false);
  return (spanish ? kind === 'wonder' ? 1.2 : 1.3 : 1) * (has(p, 'treadmillCrane') ? 1.2 : 1);
}
export function grantFreeTechnologies(p: Player) {
  const free: Tech[] = p.civilization === 'franks' ? ['horseCollar', 'heavyPlow', 'cropRotation'] : p.civilization === 'byzantines' ? ['townWatch', 'townPatrol'] : p.civilization === 'teutons' ? ['murderHoles', 'herbalMedicine'] : p.civilization === 'vikings' ? ['wheelbarrow', 'handCart'] : [];
  for (const t of free) if (p.age >= TECHS[t].age && !has(p, t)) p.techs.push(t);
}
export function unitRequirement(kind: UnitKind, p: Player, building?: BuildingKind): string | null {
  const d = UNITS[kind], civ = CIVILIZATIONS[p.civilization];
  if (d.scenarioOnly) return 'This unit cannot be trained.';
  if (d.civilization && d.civilization !== p.civilization || civ.unavailableUnits.includes(kind) || civ.unavailableUnits.includes(d.base ?? kind) || d.upgrade && civ.unavailable.includes(d.upgrade)) return 'Unavailable to this civilization.';
  if (p.age < d.age) return 'Requires ' + AGE_NAMES[d.age - 1] + '.';
  if (d.upgrade && !has(p, d.upgrade)) return 'Requires ' + TECHS[d.upgrade].name + '.';
  if (building && building !== d.building) {
    const unlock = d.additionalBuildings?.[building];
    if (!unlock) return 'Select the correct production building.';
    if (!has(p, unlock)) return 'Requires ' + TECHS[unlock].name + '.';
  }
  const missing = d.requires?.find(t => !has(p, t)); return missing ? 'Requires ' + TECHS[missing].name + '.' : null;
}
export function techRequirement(tech: Tech, owner: Owner, state: GameState): string | null {
  const p = state.players[owner], d = TECHS[tech];
  if (tech === 'spies' && state.options.mode === 'regicide') return 'Spies is replaced by Treason in Regicide.';
  if (d.legacy) return 'This research is retained only for older saved games.';
  if (d.civilization && d.civilization !== p.civilization || CIVILIZATIONS[p.civilization].unavailable.includes(tech)) return 'Unavailable to this civilization.';
  if (p.techs.includes(tech) || p.research.includes(tech)) return 'Already researched or queued.';
  if (p.age < d.age) return 'Requires ' + AGE_NAMES[d.age - 1] + '.';
  const missing = d.requires?.find(t => !has(p, t)); if (missing) return 'Requires ' + TECHS[missing].name + '.';
  if (['feudal', 'castleAge', 'imperialAge'].includes(tech)) {
    const kinds = new Set(state.buildings.filter(b => b.hp > 0 && b.owner === owner && b.progress === 1).map(b => b.kind));
    if (tech === 'imperialAge' && kinds.has('castle')) return null;
    if ((AGE_BUILDINGS[d.age] ?? []).filter(b => kinds.has(b)).length < 2) return 'Requires two different ' + AGE_NAMES[d.age - 1] + ' economic or military buildings.';
  }
  return null;
}
export const farmFood = (p: Player) => 175 + Number(has(p, 'horseCollar')) * 75 + Number(has(p, 'heavyPlow')) * 125 + Number(has(p, 'cropRotation')) * 175;
export function carryCapacity(p: Player, source: ResourceNode | Building, kind: UnitKind = 'villager'): number {
  if (kind === 'fishingShip') return 15 + 5 * count(p, 'fishingLines', 'gillnets');
  const base = (source.kind === 'boar' || source.kind === 'deer' ? 35 + (p.civilization === 'goths' ? 15 : 0) : 10) + (p.civilization === 'aztecs' ? 3 : 0);
  return base * (1 + Number(has(p, 'wheelbarrow')) * .25 + Number(has(p, 'handCart')) * .5) + Number(source.kind === 'farm' && has(p, 'heavyPlow'));
}
export function gatherRate(p: Player, source: ResourceNode | Building, kind: UnitKind = 'villager'): number {
  if (kind === 'fishingShip') return (source.kind === 'deepFish' ? .49 : source.kind === 'fishTrap' ? .35 : .28) * 1.1 ** count(p, 'fishingLines', 'gillnets') * (p.civilization === 'japanese' ? 1 + .05 * p.age : 1);
  // These work-rate effects multiply; see the versioned economy reference.
  switch (source.kind) {
    case 'tree': return .39 * 1.2 ** count(p, 'doubleBitAxe', 'bowSaw') * (has(p, 'twoManSaw') ? 1.1 : 1) * (p.civilization === 'celts' ? 1.15 : 1);
    case 'gold': return .38 * 1.15 ** count(p, 'goldMining', 'goldShaftMining');
    case 'stone': return .36 * 1.15 ** count(p, 'stoneMining', 'stoneShaftMining');
    case 'berries': return .31 * (p.civilization === 'franks' ? 1.15 : 1);
    case 'sheep': return .33 * (p.civilization === 'britons' ? 1.25 : 1);
    case 'boar': case 'deer': return .408 * (p.civilization === 'mongols' ? 1.4 : 1);
    case 'shoreFish': return .426;
    default: return .319;
  }
}
// King and the original campaign commander have no validated DE record yet.
const SCENARIO_COMBAT: Record<'king' | 'commander', CombatProfile> = {
  king: { attacks: {}, armors: { 3: 0, 4: 0, 31: 0 } },
  commander: { attacks: { 4: 12 }, armors: { 3: 2, 4: 2, 8: 0, 31: 0 } },
};
export function combatStats(entity: Unit | Building, p: Player): CombatProfile {
  if (entity.entity === 'building') {
    const s = buildingStats(entity.kind, p);
    const profile = entity.kind === 'tower' && has(p, 'keep') ? BUILDING_COMBAT_UPGRADES.keep
      : entity.kind === 'tower' && has(p, 'guardTower') ? BUILDING_COMBAT_UPGRADES.guardTower
      : entity.kind === 'wall' && has(p, 'fortifiedWall') ? BUILDING_COMBAT_UPGRADES.fortifiedWall
      : BUILDING_COMBAT[entity.kind];
    const attacks: Partial<Record<number, number>> = s.attack ? { ...profile.attacks, 3: s.attack } : {};
    if (s.attack && s.bonuses.ship !== undefined) attacks[16] = s.bonuses.ship;
    // Masonry/Architecture increase class 11, not class 21 or every bonus.
    return { attacks, armors: { ...profile.armors, 3: s.pierceArmor, 4: s.armor, 11: (profile.armors[11] ?? 0) + s.bonusArmor } };
  }
  const kind = entity.kind, def = UNITS[kind], base = def.base ?? kind;
  const profile = kind === 'horse' ? HORSE_COMBAT : kind === 'king' || kind === 'commander' ? SCENARIO_COMBAT[kind]
    : kind === 'trebuchet' && entity.packed ? PACKED_TREBUCHET : UNIT_COMBAT[kind];
  const s = unitStats(kind, p, entity), attacks = { ...profile.attacks };
  if (s.attack) attacks[def.damageType === 'pierce' ? 3 : 4] = s.attack;
  if (def.charge && (entity.charge ?? def.charge.maximum) >= def.charge.maximum) attacks[4] = (attacks[4] ?? 0) + def.charge.maximum;
  const add = (category: number, amount: number) => { attacks[category] = (attacks[category] ?? 0) + amount; };
  const multiply = (category: number, percent: number) => {
    if (attacks[category] !== undefined) attacks[category] = Math.floor(attacks[category]! * percent / 100);
  };
  if (kind === 'villager' && has(p, 'sappers')) { add(11, 15); add(13, 15); add(17, 3); }
  if (isInfantry(kind) && has(p, 'arson')) add(21, 2);
  if (isInfantry(kind) && has(p, 'chieftains')) { add(8, 5); add(30, 4); }
  if (isInfantry(kind) && p.civilization === 'goths') add(21, p.age - 1);
  if (kind === 'eagleScout' && p.age >= 3) { add(8, 2); add(16, 1); add(30, 1); add(34, 1); }
  if (base === 'mountedCrossbowman' && has(p, 'cranequins')) add(1, 2);
  if (isMountedArcher(kind) && has(p, 'parthianTactics')) add(27, 2);
  if (p.civilization === 'japanese' && def.class === 'cavalryArcher' && !isGunpowder(kind)) { add(15, 2); add(38, -2); }
  // Current Cataphract base profiles already include 13/18 vs. infantry.
  // Logistica no longer adds the obsolete 147949 +6 bonus.
  if (isRam(kind)) add(11, entity.cargo.length * 10);
  if (has(p, 'siegeEngineers')) {
    if (kind === 'petard') { multiply(11, 140); multiply(22, 140); multiply(26, 140); }
    else if (base === 'demolitionRaft') multiply(11, 140);
    else if (['dromon', 'catapultGalleon'].includes(kind)) { multiply(11, 120); multiply(22, 120); multiply(26, 120); }
    else if (def.class === 'siege') multiply(11, 120);
  }
  return { attacks, armors: { ...profile.armors, 3: s.pierceArmor, 4: s.armor } };
}
export function attackDamage(attacker: Unit | Building, target: Unit | Building, state: GameState): number {
  const attacks = combatStats(attacker, state.players[attacker.owner]).attacks;
  const armors = combatStats(target, state.players[target.owner]).armors;
  return classDamage(attacks, armors);
}
export function classDamage(attacks: CombatProfile['attacks'], armors: CombatProfile['armors']): number {
  const entries = Object.entries(attacks);
  if (!entries.length) return 0;
  let damage = 0;
  for (const [category, amount] of entries) {
    const armor = armors[Number(category)];
    // Zero is an existing class; absent armor classes do not receive a bonus.
    // The Japanese +2 archer-class bonus has an explicit -2 skirmisher-class
    // cancellation. Keep other negative classes under the existing policy.
    if (armor !== undefined) damage += Number(category) === 38 && amount! < 0 ? amount! - armor : Math.max(0, amount! - armor);
  }
  return Math.max(1, damage);
}
export function refreshStats(entity: Unit | Building, p: Player) {
  const hp = entity.entity === 'unit' ? unitStats(entity.kind, p).hp : buildingStats(entity.kind, p).hp;
  const proportion = entity.entity === 'building' && entity.progress < 1 ? entity.progress : 1;
  entity.hp = Math.max(1, Math.min(hp, entity.hp + (hp - entity.maxHp) * proportion)); entity.maxHp = hp;
  if (entity.entity === 'unit') {
    const charge = unitCharge(entity.kind, p);
    if (charge) entity.charge = Math.min(entity.charge ?? charge.maximum, charge.maximum); else delete entity.charge;
  }
}
export const isGatherable = (e: Entity): e is ResourceNode | Building => (e.entity === 'resource' && e.kind !== 'relic' || e.entity === 'building' && ['farm', 'fishTrap'].includes(e.kind)) && e.amount > 0;
export function canGather(u: Unit, e: Entity): e is ResourceNode | Building {
  if (e.entity === 'unit' || e.entity === 'building' && e.owner !== u.owner) return false;
  if (u.kind === 'fishingShip') return ['shoreFish', 'deepFish', 'fishTrap'].includes(e.kind);
  return u.kind === 'villager' && (e.entity === 'resource' && !['relic', 'deepFish'].includes(e.kind) || e.kind === 'farm');
}
export const isDropoff = (u: Unit, b: Building) => b.owner === u.owner && b.progress === 1 && (u.kind === 'fishingShip' ? b.kind === 'dock' : u.kind === 'villager' && (b.kind === 'townCenter' || b.kind === 'mill' && u.carryKind === 'food' || b.kind === 'lumberCamp' && u.carryKind === 'wood' || b.kind === 'miningCamp' && ['gold', 'stone'].includes(u.carryKind)));
