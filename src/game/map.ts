import type { GameState, Point, ResourceNode, NodeKind, Resource } from './types';

export function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let n = Math.imul(t ^ t >>> 15, 1 | t);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export function terrainAt(state: Pick<GameState, 'size' | 'terrain'>, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= state.size || y >= state.size) return 2;
  return state.terrain[Math.floor(y) * state.size + Math.floor(x)];
}

export function generateMap(seed: number, size = 60): { terrain: number[]; nodes: ResourceNode[] } {
  const random = seeded(seed);
  const terrain = new Array<number>(size * size).fill(0);
  const nodes: ResourceNode[] = [];
  let id = 1000;
  const bases: Point[] = [{ x: 15, y: 29 }, { x: 44, y: 27 }];
  for (let y = 0; y < size; y++) {
    const river = 30 + Math.sin(y / 8) * 2.2;
    for (let x = 0; x < size; x++) {
      let type = 0;
      if (Math.abs(x - river) < 1.65) type = 2;
      else if (Math.abs(x - river) < 2.8) type = 4;
      if ((y >= 27 && y <= 29 || y >= 11 && y <= 12 || y >= 44 && y <= 45) && Math.abs(x - river) < 3.1) type = 3;
      if (Math.abs(y - (28 + Math.sin(x / 5) * 1.2)) < 1.6 && type === 0) type = 1;
      for (const base of bases) if (Math.hypot(x - base.x, y - base.y) < 5.5 && type === 0) type = random() < .75 ? 1 : 0;
      terrain[y * size + x] = type;
    }
  }
  const deposits: [NodeKind, number, number][] = [
    ['berries', 10, 23], ['gold', 22, 25], ['stone', 19, 35],
    ['berries', 41, 23], ['gold', 49, 33], ['stone', 38, 32],
    ['gold', 24, 9], ['gold', 35, 45], ['stone', 10, 44],
  ];
  const addNode = (kind: NodeKind, x: number, y: number) => {
    x = Math.floor(x) + .5; y = Math.floor(y) + .5;
    const ground = terrainAt({ size, terrain }, x, y);
    if (x < 2 || y < 2 || x > size - 2 || y > size - 2 || (kind === 'tree' ? ground !== 0 : ground === 2 || ground === 3) || nodes.some(n => n.x === x && n.y === y)) return;
    if (kind === 'tree' && deposits.some(([, cx, cy]) => Math.hypot(x - cx - 1, y - cy - 1) < 3)) return;
    const resource: Resource = kind === 'tree' ? 'wood' : kind === 'berries' ? 'food' : kind;
    nodes.push({ entity: 'resource', id: id++, kind, resource, x, y, amount: kind === 'tree' ? 180 : kind === 'berries' ? 225 : 600, variant: Math.floor(random() * 8) });
  };
  const groves = [
    [8, 19, 5.2], [22, 17, 5], [7, 36, 4.2], [23, 38, 4], [17, 46, 5.5],
    [7, 7, 6], [20, 5, 5], [42, 16, 4.5], [52, 26, 4], [41, 38, 5], [52, 48, 6], [45, 7, 5],
  ];
  for (const [cx, cy, r] of groves) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.hypot(x - cx, y - cy) < r && random() > .28 && !bases.some(b => Math.hypot(x - b.x, y - b.y) < 7)) addNode('tree', x, y);
    }
  }
  for (const [kind, cx, cy] of deposits) {
    for (let i = 0; i < 7; i++) addNode(kind, cx + (i % 3), cy + Math.floor(i / 3));
  }
  return { terrain, nodes };
}
