import { buildingLevel } from './rules';
import type { Building, BuildingMemory, Entity, GameState, Point } from './types';

export function pointVisible(state: GameState, point: Point): boolean {
  const x = Math.floor(point.x), y = Math.floor(point.y);
  return x >= 0 && y >= 0 && x < state.size && y < state.size && state.fog[y * state.size + x] === 2;
}

export function entityVisible(state: GameState, entity: Entity): boolean {
  return entity.entity !== 'resource' && entity.owner === 1 || pointVisible(state, entity);
}

export function buildingAppearance(building: Building, state: GameState) {
  const player = state.players[building.owner];
  let shape = 2;
  if (building.kind === 'wall' || building.kind === 'palisade') {
    const neighbors = state.buildings.filter(b => b.hp > 0 && b.owner === building.owner && b.id !== building.id && ['wall', 'palisade', 'gate'].includes(b.kind) && entityVisible(state, b));
    const has = (dx: number, dy: number) => neighbors.some(b => Math.abs(b.x - building.x - dx) < .2 && Math.abs(b.y - building.y - dy) < .2);
    if (has(1, 0) && has(-1, 0)) shape = 1;
    else if (has(0, 1) && has(0, -1)) shape = 0;
    else if (has(1, -1) && has(-1, 1)) shape = 3;
    else if (has(1, 1) && has(-1, -1)) shape = 4;
  }
  return { civilization: player.civilization, age: player.age, level: buildingLevel(building.kind, player), shape };
}

export function rememberBuildings(state: GameState): void {
  const owned = new Set(state.buildings.filter(b => b.owner === 1).map(b => b.id));
  // Revisiting the site erases an obsolete silhouette, even if the building
  // was destroyed or replaced while hidden. Hidden changes never update it.
  const memories = new Map(state.rememberedBuildings.filter(m => !pointVisible(state, m) && !owned.has(m.id)).map(m => [m.id, m]));
  for (const b of state.buildings) if (b.owner === 2 && b.hp > 0 && pointVisible(state, b)) {
    const memory: BuildingMemory = { entity: 'memory', id: b.id, kind: b.kind, owner: 2, x: b.x, y: b.y, progress: b.progress, gateOpen: b.gateOpen, ...buildingAppearance(b, state) };
    memories.set(b.id, memory);
  }
  state.rememberedBuildings = [...memories.values()];
}

export function hiddenBuildings(state: GameState): BuildingMemory[] {
  return state.rememberedBuildings.filter(m => !pointVisible(state, m));
}
