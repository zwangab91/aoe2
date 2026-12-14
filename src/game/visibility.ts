import { buildingLevel } from './rules';
import type { Building, BuildingMemory, Entity, GameState, Owner, Point } from './types';

export const fogFor = (state: GameState, viewer: Owner) => viewer === 1 ? state.fog : state.opponentView.fog;
export const buildingMemories = (state: GameState, viewer: Owner) => viewer === 1 ? state.rememberedBuildings : state.opponentView.buildings;

export function pointVisible(state: GameState, point: Point, viewer: Owner = 1): boolean {
  const x = Math.floor(point.x), y = Math.floor(point.y);
  return x >= 0 && y >= 0 && x < state.size && y < state.size && fogFor(state, viewer)[y * state.size + x] === 2;
}

export function pointExplored(state: GameState, point: Point, viewer: Owner = 1): boolean {
  const x = Math.floor(point.x), y = Math.floor(point.y);
  return x >= 0 && y >= 0 && x < state.size && y < state.size && fogFor(state, viewer)[y * state.size + x] > 0;
}

export function entityVisible(state: GameState, entity: Entity, viewer: Owner = 1): boolean {
  // Supported Gaia resources have FogVisibility=1 in the pinned DE 147949
  // extraction. Keep them visible on explored ground, unlike enemy units.
  // Current-DE ownership exceptions and exact update timing remain unverified.
  return entity.entity === 'resource' ? pointExplored(state, entity, viewer) : entity.owner === viewer || pointVisible(state, entity, viewer);
}

export function buildingAppearance(building: Building, state: GameState, viewer: Owner = 1) {
  const player = state.players[building.owner];
  let shape = 2;
  if (building.kind === 'wall' || building.kind === 'palisade') {
    const neighbors = state.buildings.filter(b => b.hp > 0 && b.owner === building.owner && b.id !== building.id && ['wall', 'palisade', 'palisadeGate', 'gate'].includes(b.kind) && entityVisible(state, b, viewer));
    const has = (dx: number, dy: number) => neighbors.some(b => Math.abs(b.x - building.x - dx) < .2 && Math.abs(b.y - building.y - dy) < .2);
    if (has(1, 0) && has(-1, 0)) shape = 1;
    else if (has(0, 1) && has(0, -1)) shape = 0;
    else if (has(1, -1) && has(-1, 1)) shape = 3;
    else if (has(1, 1) && has(-1, -1)) shape = 4;
  }
  return { civilization: player.civilization, age: player.age, level: buildingLevel(building.kind, player), shape };
}

export function rememberBuildings(state: GameState, viewer: Owner = 1): void {
  const owned = new Set(state.buildings.filter(b => b.owner === viewer).map(b => b.id));
  // Revisiting the site erases an obsolete silhouette, even if the building
  // was destroyed or replaced while hidden. Hidden changes never update it.
  const memories = new Map(buildingMemories(state, viewer).filter(m => !pointVisible(state, m, viewer) && !owned.has(m.id)).map(m => [m.id, m]));
  for (const b of state.buildings) if (b.owner !== viewer && b.hp > 0 && pointVisible(state, b, viewer)) {
    const memory: BuildingMemory = { entity: 'memory', id: b.id, kind: b.kind, owner: b.owner, x: b.x, y: b.y, progress: b.progress, gateOpen: b.gateOpen, ...buildingAppearance(b, state, viewer) };
    memories.set(b.id, memory);
  }
  if (viewer === 1) state.rememberedBuildings = [...memories.values()];
  else state.opponentView.buildings = [...memories.values()];
}

export function hiddenBuildings(state: GameState, viewer: Owner = 1): BuildingMemory[] {
  return buildingMemories(state, viewer).filter(m => !pointVisible(state, m, viewer));
}
