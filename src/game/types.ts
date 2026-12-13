export type Resource = 'food' | 'wood' | 'gold' | 'stone';
export type Stockpile = Record<Resource, number>;
export type Cost = Partial<Stockpile>;
export type Owner = 1 | 2;
export type UnitKind = 'villager' | 'spearman' | 'archer' | 'scout' | 'knight' | 'ram';
export type BuildingKind = 'townCenter' | 'house' | 'barracks' | 'archery' | 'stable' | 'mill' | 'lumberCamp' | 'miningCamp' | 'farm' | 'tower' | 'castle' | 'blacksmith';
export type NodeKind = 'tree' | 'berries' | 'gold' | 'stone';
export type Tech = 'feudal' | 'castleAge' | 'forging' | 'fletching' | 'wheelbarrow';
export type Point = { x: number; y: number };
export type Difficulty = 'relaxed' | 'standard' | 'veteran';

export interface UnitDefinition {
  name: string; description: string; hp: number; attack: number; range: number;
  speed: number; armor: number; cooldown: number; cost: Cost; trainTime: number;
  age: number; building: BuildingKind; hotkey: string;
}
export interface BuildingDefinition {
  name: string; description: string; size: number; hp: number; cost: Cost;
  buildTime: number; age: number; population?: number; hotkey: string;
}
export interface TechDefinition {
  name: string; description: string; cost: Cost; time: number; age: number; building: BuildingKind;
}
export type Order =
  | { type: 'idle' }
  | { type: 'move' | 'attackMove'; x: number; y: number }
  | { type: 'gather' | 'build' | 'attack'; target: number }
  | { type: 'return'; target: number; resume: number };

export interface Unit extends Point {
  entity: 'unit'; id: number; kind: UnitKind; owner: Owner; hp: number; maxHp: number;
  order: Order; path: Point[]; pathTimer: number; cooldown: number; work: number;
  carrying: number; carryKind: Resource; facing: number; lastHit: number;
}
export interface Production { kind: UnitKind | Tech; type: 'unit' | 'tech'; elapsed: number; duration: number }
export interface Building extends Point {
  entity: 'building'; id: number; kind: BuildingKind; owner: Owner; hp: number; maxHp: number;
  progress: number; queue: Production[]; rally: Point | null; cooldown: number; lastHit: number;
  amount: number;
}
export interface ResourceNode extends Point {
  entity: 'resource'; id: number; kind: NodeKind; resource: Resource; amount: number; variant: number;
}
export type Entity = Unit | Building | ResourceNode;
export interface Player {
  resources: Stockpile; age: number; techs: Tech[]; research: Tech[];
  gathered: Stockpile; kills: number; lost: number;
}
export interface GameEvent { id: number; time: number; text: string; type: 'info' | 'success' | 'warning' | 'battle'; x?: number; y?: number }
export interface Effect extends Point { kind: 'hit' | 'arrow' | 'death' | 'complete'; life: number; maxLife: number; tx?: number; ty?: number; owner?: Owner }
export interface GameState {
  version: 1; seed: number; size: number; terrain: number[]; fog: number[];
  units: Unit[]; buildings: Building[]; nodes: ResourceNode[];
  players: Record<Owner, Player>; time: number; nextId: number; eventId: number;
  events: GameEvent[]; effects: Effect[]; difficulty: Difficulty; status: 'playing' | 'victory' | 'defeat';
  ai: { nextThink: number; nextRaid: number; raids: number }; fogTimer: number;
}
