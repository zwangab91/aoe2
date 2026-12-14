import type { CombatClasses } from './combat-classes';
import type { ProjectileVisual } from './ranged-data';
export type Resource = 'food' | 'wood' | 'gold' | 'stone';
export type Stockpile = Record<Resource, number>;
export type Cost = Partial<Stockpile>;
export type Owner = 1 | 2;
export type UnitKind = 'mangudai' | 'eliteMangudai' | 'steppeLancer' | 'eliteSteppeLancer' | 'berserk' | 'eliteBerserk' | 'longship' | 'eliteLongship' | 'horse' | 'tarkan' | 'eliteTarkan' | 'teutonicKnight' | 'eliteTeutonicKnight' | 'samurai' | 'eliteSamurai' | 'catapultGalleon' | 'xolotlWarrior' | 'eagleScout' | 'eagleWarrior' | 'eliteEagleWarrior' | 'jaguarWarrior' | 'eliteJaguarWarrior' | 'villager' | 'militia' | 'manAtArms' | 'longSwordsman' | 'twoHandedSwordsman' | 'champion'
  | 'spearman' | 'pikeman' | 'halberdier' | 'archer' | 'crossbowman' | 'arbalester' | 'skirmisher' | 'eliteSkirmisher'
  | 'scout' | 'lightCavalry' | 'hussar' | 'knight' | 'cavalier' | 'paladin' | 'camel' | 'heavyCamel'
  | 'cavalryArcher' | 'heavyCavalryArcher' | 'ram' | 'cappedRam' | 'siegeRam' | 'siegeTower' | 'mangonel' | 'onager' | 'siegeOnager'
  | 'scorpion' | 'heavyScorpion' | 'trebuchet' | 'bombardCannon' | 'handCannoneer' | 'monk'
  | 'longbowman' | 'eliteLongbowman' | 'throwingAxeman' | 'eliteThrowingAxeman' | 'cataphract' | 'eliteCataphract'
  | 'conquistador' | 'eliteConquistador' | 'missionary' | 'woadRaider' | 'eliteWoadRaider' | 'huskarl' | 'eliteHuskarl'
  | 'fishingShip' | 'transportShip' | 'tradeCog' | 'tradeCart' | 'galley' | 'warGalley' | 'galleon' | 'dromon' | 'hulk' | 'warHulk' | 'carrack'
  | 'mountedCrossbowman' | 'heavyMountedCrossbowman' | 'varangianGuard' | 'eliteVarangianGuard'
  | 'fireGalley' | 'fireShip' | 'fastFireShip' | 'demolitionRaft' | 'demolitionShip' | 'heavyDemolitionShip' | 'cannonGalleon' | 'eliteCannonGalleon' | 'petard' | 'king' | 'commander';
export type BuildingKind = 'townCenter' | 'house' | 'barracks' | 'archery' | 'stable' | 'mill' | 'lumberCamp' | 'miningCamp' | 'farm' | 'tower' | 'castle' | 'blacksmith'
  | 'market' | 'monastery' | 'siegeWorkshop' | 'university' | 'palisade' | 'palisadeGate' | 'wall' | 'gate' | 'wonder' | 'dock' | 'fishTrap' | 'outpost' | 'bombardTower';
export type NodeKind = 'tree' | 'berries' | 'gold' | 'stone' | 'sheep' | 'boar' | 'deer' | 'relic' | 'shoreFish' | 'deepFish';
export type Tech = 'eliteMangudai' | 'eliteSteppeLancer' | 'nomads' | 'drill' | 'eliteBerserk' | 'eliteLongship' | 'chieftains' | 'bogsveigar' | 'eliteTarkan' | 'marauders' | 'atheism' | 'eliteTeutonicKnight' | 'ironclad' | 'crenellations' | 'eliteSamurai' | 'yasama' | 'kataparuto' | 'devotion' | 'heresy' | 'eagleWarrior' | 'eliteEagleWarrior' | 'eliteJaguarWarrior' | 'atlatl' | 'garlandWars' | 'eliteHuskarl' | 'anarchy' | 'perfusion' | 'eliteWoadRaider' | 'stronghold' | 'furorCeltica' | 'feudal' | 'castleAge' | 'imperialAge' | 'loom' | 'wheelbarrow' | 'handCart' | 'townWatch' | 'townPatrol'
  | 'doubleBitAxe' | 'bowSaw' | 'twoManSaw' | 'horseCollar' | 'heavyPlow' | 'cropRotation'
  | 'goldMining' | 'goldShaftMining' | 'stoneMining' | 'stoneShaftMining'
  | 'forging' | 'ironCasting' | 'blastFurnace' | 'fletching' | 'bodkinArrow' | 'bracer'
  | 'scaleMailArmor' | 'chainMailArmor' | 'plateMailArmor' | 'paddedArcherArmor' | 'leatherArcherArmor' | 'ringArcherArmor'
  | 'scaleBardingArmor' | 'chainBardingArmor' | 'plateBardingArmor' | 'bloodlines' | 'husbandry' | 'thumbRing' | 'squires'
  | 'manAtArms' | 'longSwordsman' | 'twoHandedSwordsman' | 'champion' | 'pikeman' | 'halberdier'
  | 'crossbowman' | 'arbalester' | 'eliteSkirmisher' | 'lightCavalry' | 'hussar' | 'cavalier' | 'paladin' | 'heavyCamel' | 'heavyCavalryArcher'
  | 'cappedRam' | 'siegeRam' | 'onager' | 'siegeOnager' | 'heavyScorpion'
  | 'ballistics' | 'chemistry' | 'siegeEngineers' | 'masonry' | 'architecture' | 'guardTower' | 'keep' | 'murderHoles' | 'arrowslits' | 'parthianTactics'
  | 'sanctity' | 'fervor' | 'redemption' | 'atonement' | 'blockPrinting' | 'illumination' | 'theocracy' | 'faith' | 'herbalMedicine'
  | 'guilds' | 'coinage' | 'banking' | 'spies' | 'conscription' | 'eliteLongbowman' | 'eliteThrowingAxeman' | 'eliteCataphract' | 'yeomen' | 'beardedAxe' | 'logistica'
  | 'warGalley' | 'galleon' | 'fastFireShip' | 'heavyDemolitionShip' | 'cannonGalleon' | 'eliteCannonGalleon' | 'careening' | 'dryDock' | 'shipwright' | 'caravan'
  | 'demolitionShip' | 'fishingLines' | 'gillnets' | 'clinkerConstruction' | 'carvelHull' | 'siphons' | 'incendiaries'
  | 'heavyMountedCrossbowman' | 'eliteVarangianGuard' | 'arson' | 'gambesons' | 'cranequins' | 'ordonnanceCompanies' | 'chivalry'
  | 'eliteConquistador' | 'inquisition' | 'supremacy' | 'warwolf' | 'greekFire'
  | 'fortifiedWall' | 'bombardTower' | 'hoardings' | 'heatedShot' | 'sappers' | 'treadmillCrane';
export type Point = { x: number; y: number };
export type Difficulty = 'relaxed' | 'standard' | 'veteran';
export type UnitClass = 'animal' | 'villager' | 'infantry' | 'spearman' | 'archer' | 'skirmisher' | 'cavalry' | 'camel' | 'cavalryArcher' | 'siege' | 'monk' | 'building' | 'ship' | 'trade' | 'king';
export type Stance = 'aggressive' | 'defensive' | 'standGround' | 'noAttack';
export type Formation = 'line' | 'box' | 'spread' | 'flank';
export type Civilization = 'mongols' | 'vikings' | 'huns' | 'teutons' | 'japanese' | 'britons' | 'franks' | 'byzantines' | 'spanish' | 'celts' | 'goths' | 'aztecs';
export type MapKind = 'rivers' | 'arabia' | 'blackForest' | 'islands' | 'coastal' | 'nomad';
export type ScenarioId = 'orleansRoad' | 'orleansSiege' | 'orleansRelief';
export type GameMode = 'randomMap' | 'deathMatch' | 'regicide' | 'suddenDeath' | 'campaign';
export interface ScenarioProgress { id: ScenarioId; heroId: number; targets: number[]; flags: string[]; nextWave: number; waves: number; }
export interface MatchOptions { mode: GameMode; scenario: ScenarioId | null; start: 'standard' | 'settlement'; map: MapKind; civilization: Civilization; enemyCivilization: Civilization; populationLimit: number; victory: 'conquest' | 'standard' | 'strongholds'; }

export interface UnitDefinition {
  name: string; description: string; hp: number; attack: number; range: number;
  speed: number; armor: number; cooldown: number; cost: Cost; trainTime: number;
  age: number; building: BuildingKind; hotkey: string;
  additionalBuildings?: Partial<Record<BuildingKind, Tech>>;
  class: UnitClass; damageType: 'melee' | 'pierce'; pierceArmor: number;
  requires?: Tech[];
  base?: UnitKind; upgrade?: Tech; minRange?: number; splash?: number; vision?: number;
  civilization?: Civilization;
  domain?: 'land' | 'water'; cargo?: number; suicide?: boolean;
  packedStats?: { speed: number; armor: number; pierceArmor: number };
  charge?: { maximum: number; rechargeTime: number; minimumRange: number; range: number; speedMultiplier: number };
  scenarioOnly?: boolean; population?: number; attackGround?: boolean; cutsTrees?: 'single' | 'area'; splashAllies?: boolean;
}
export interface BuildingDefinition {
  name: string; description: string; size: number; hp: number; cost: Cost;
  buildTime: number; age: number; population?: number; hotkey: string;
  requires?: BuildingKind[]; garrison?: number; attack?: number; range?: number;
  meleeArmor?: number; pierceArmor?: number;
  bonuses?: Partial<Record<UnitClass, number>>;
  placement?: 'land' | 'water' | 'shore'; builder?: UnitKind;
  requiresTechs?: Tech[]; vision?: number; cooldown?: number;
}
export interface TechDefinition {
  name: string; description: string; cost: Cost; time: number; age: number; building: BuildingKind;
  requires?: Tech[]; upgradeFrom?: UnitKind; upgradeTo?: UnitKind;
  upgrades?: { from: UnitKind; to: UnitKind }[]; legacy?: boolean;
  civilization?: Civilization;
}
export type Order =
  | { type: 'idle' }
  | { type: 'pack' | 'unpack' }
  | { type: 'move' | 'attackMove'; x: number; y: number }
  | { type: 'attackGround'; x: number; y: number }
  | { type: 'patrol'; x: number; y: number; origin: Point; returning: boolean }
  | { type: 'unload'; x: number; y: number; land: Point; unitId?: number }
  | { type: 'trade'; home: number; partner: number; returning: boolean; loaded: number }
  | { type: 'attack' | 'convert' | 'gather' | 'relic'; target: number; lastSeen?: Point }
  | { type: 'build' | 'repair' | 'garrison' | 'heal' | 'follow' | 'guard' | 'board'; target: number }
  | { type: 'return'; target: number; resume: number };

export interface CombatDisplay { attack: number; armor: number; pierceArmor: number; range: number; }
export interface Unit extends Point {
  /** Display-only observed stats in a multiplayer snapshot, never simulation input. */
  observedCombat?: CombatDisplay;
  entity: 'unit'; id: number; kind: UnitKind; owner: Owner; hp: number; maxHp: number;
  order: Order; path: Point[]; pathTimer: number; cooldown: number; work: number;
  carrying: number; carryKind: Resource; facing: number; lastHit: number;
  orders: Order[]; stance: Stance; formation: Formation; anchor: Point;
  garrisonedIn: number | null; faith: number; relicId: number | null; packed: boolean;
  cargo: number[];
  /** Jaguar military-kill attack stacks. Absent in earlier version-12 saves. */
  militaryKills?: number;
  /** Intrinsic or researched rechargeable attack ability. Absent on ordinary units. */
  charge?: number;
  /** An automatic engagement interrupted an idle post or standing route. */
  autoCombat?: boolean;
  attackWindup: { target: number | null; point: Point; elapsed: number } | null;
  /** Town Bell work bookmark; absent on older saves and unrelated garrisons. */
  shelter?: { bell: number; target: number; order: Order; orders: Order[]; anchor: Point; returning: boolean };
}
export interface Production { kind: UnitKind | Tech; type: 'unit' | 'tech'; elapsed: number; duration: number; paidCost?: Cost }
export interface Building extends Point {
  observedCombat?: CombatDisplay;
  entity: 'building'; id: number; kind: BuildingKind; owner: Owner; hp: number; maxHp: number;
  progress: number; queue: Production[]; rally: Point | null; cooldown: number; lastHit: number;
  amount: number; paidCost?: Cost;
  garrison: number[]; relics: number[]; gateOpen: boolean; gateLocked: boolean; autoReseed: boolean; rallyTarget: number | null; attackTarget: number | null;
  bellRinging?: boolean;
}
// Only the observed appearance survives lost sight. No live HP, queues,
// occupants, rally points or player research are stored in a fog silhouette.
export interface BuildingMemory extends Point {
  entity: 'memory'; id: number; kind: BuildingKind; owner: Owner;
  progress: number; gateOpen: boolean;
  civilization: Civilization; age: number; level: number; shape: number;
}
export interface ResourceNode extends Point {
  entity: 'resource'; id: number; kind: NodeKind; resource: Resource; amount: number; variant: number;
  hp?: number; owner?: Owner | 0; destination?: Point | null; target?: number | null; cooldown?: number;
  /** Neutral wildlife state; older saves initialize home at the current position. */
  deer?: { home: Point; mode: 'idle' | 'flee' | 'return'; rest: number; path: Point[]; retry: number };
  /** Cached sheep/boar route, omitted from multiplayer projections. */
  animalRoute?: { goal: Point; path: Point[]; retry: number };
  herdQueue?: Point[];
  /** Actual last movement heading, in world radians; no route intent is exposed. */
  sheepMotion?: { facing: number; moving: boolean };
}
export type Entity = Unit | Building | ResourceNode;
export interface Player {
  resources: Stockpile; age: number; techs: Tech[]; research: Tech[];
  gathered: Stockpile; kills: number; lost: number;
  civilization: Civilization; resigned: boolean;
  treasonUntil?: number;
  /** One-time opening progress, retained after a town is destroyed or converted. */
  nomadOpening?: { settled: boolean; horsePending: Point | null };
  /** Population retained from completed Houses lost after researching Nomads. */
  nomadsHousing?: number;
}
export interface GameEvent { owner?: Owner; id: number; time: number; text: string; type: 'info' | 'success' | 'warning' | 'battle'; x?: number; y?: number }
export interface Effect extends Point { kind: 'hit' | 'arrow' | 'death' | 'complete'; life: number; maxLife: number; tx?: number; ty?: number; owner?: Owner }
export interface Projectile extends Point {
  id: number; owner: Owner; sourceId: number; target: number | null;
  tx: number; ty: number; elapsed: number; duration: number; attacks: CombatClasses;
  radius: number; blastRadius: number; splashAllies: boolean; splashScale: number;
  ground: boolean; volley: number; cutsTrees?: 'single' | 'area';
  // Null denotes an endpoint impact; an array records each piercing contact.
  hitIds: number[] | null;
  visual: ProjectileVisual; arc: number;
}
export interface GameState {
  version: 12; seed: number; size: number; terrain: number[]; fog: number[];
  units: Unit[]; buildings: Building[]; nodes: ResourceNode[];
  rememberedBuildings: BuildingMemory[];
  opponentView: { fog: number[]; buildings: BuildingMemory[] };
  players: Record<Owner, Player>; time: number; nextId: number; eventId: number;
  events: GameEvent[]; effects: Effect[]; difficulty: Difficulty; status: 'playing' | 'victory' | 'defeat';
  projectiles: Projectile[]; randomState: number;
  ai: { nextThink: number; nextRaid: number; raids: number; scout: number | null; shelterUntil?: Record<string, number> }; fogTimer: number;
  scenario: ScenarioProgress | null; options: MatchOptions; market: Record<'food' | 'wood' | 'stone', number>;
  victoryTimers: Record<Owner, { wonder: number; relic: number }>;
  /** Display-only authenticated snapshot data, discarded when loading saves. */
  observedIntelligence?: { spiesGold: number | null; kingSignals: Point[] };
  /** Public active-objective duration without exposing the opponent's research. */
  observedVictoryDuration?: number;
  /** Own active relic-income rate from the authority, without enemy tech data. */
  observedRelicGoldRate?: number;
}
