import type { GameState, MapKind, Point, ResourceNode, NodeKind, Resource } from './types';
import { DEER } from './deer';
import { nomadVillagers } from './nomad';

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
    const resource: Resource = kind === 'tree' ? 'wood' : kind === 'gold' ? 'gold' : kind === 'stone' ? 'stone' : 'food';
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

export function generateRandomMap(seed: number, kind: MapKind, size = 96): { terrain: number[]; nodes: ResourceNode[]; bases: Point[] } {
  const random = seeded(seed), terrain = Array<number>(size * size).fill(0), nodes: ResourceNode[] = [];
  const bases = [{ x: size / 4, y: size / 2 }, { x: size * 3 / 4, y: size / 2 }];
  if (kind === 'nomad') for (const base of bases) { base.x += Math.floor(random() * 9) - 4; base.y += Math.floor(random() * 13) - 6; }
  const scattered = kind === 'nomad' ? bases.flatMap(nomadVillagers) : [];
  const occupied = new Set<number>();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const river = size / 2 + Math.sin(y / 10) * 3, distance = Math.abs(x - river);
    let ground = random() < .05 ? 1 : 0;
    if (kind === 'rivers') {
      if (distance < 2) ground = 2; else if (distance < 3.2) ground = 4;
      if ([size * .22, size * .5, size * .78].some(crossing => Math.abs(y - crossing) < 2) && distance < 3.5) ground = 3;
    }
    if (kind === 'islands') {
      const mainland = Math.min(...bases.map(b => Math.hypot(x - b.x, y - b.y) - (18 + Math.sin((y + seed % 19) / 4) * 1.3)));
      const neutral = Math.hypot(x - size / 2, y - size * .17) - 8;
      const edge = Math.min(mainland, neutral);
      ground = edge > 0 ? 2 : edge > -1.8 ? 4 : ground;
    }
    if (kind === 'coastal') { const edge = y - (size * .68 + Math.sin(x / 9) * 2); ground = edge > 0 ? 2 : edge > -2 ? 4 : ground; }
    if (kind === 'nomad') {
      const edge = Math.hypot((x - size / 2) / (size * .46), (y - size / 2) / (size * .39)) + Math.sin((x + seed % 17) / 9) * Math.cos(y / 11) * .035;
      ground = edge > 1 ? 2 : edge > .94 ? 4 : ground;
      if (scattered.some(p => Math.hypot(x - p.x, y - p.y) < 2.5)) ground = 0;
    }
    if (bases.some(b => Math.hypot(x - b.x, y - b.y) < 5)) ground = random() < .7 ? 1 : 0;
    terrain[y * size + x] = ground;
  }
  function add(kind: NodeKind, x: number, y: number, owner: 0 | 1 | 2 = 0) {
    x = Math.floor(x) + .5; y = Math.floor(y) + .5;
    const tile = Math.floor(y) * size + Math.floor(x);
    const fish = kind === 'shoreFish' || kind === 'deepFish';
    if (x < 2 || y < 2 || x > size - 2 || y > size - 2 || occupied.has(tile) || (fish ? terrain[tile] !== 2 : [2, 3].includes(terrain[tile]))) return;
    if (bases.some(b => Math.abs(x - b.x) < 3 && Math.abs(y - b.y) < 3)) return;
    if (scattered.some(p => Math.hypot(x - p.x, y - p.y) < 1.5)) return;
    const resource = kind === 'tree' ? 'wood' : kind === 'stone' ? 'stone' : kind === 'gold' || kind === 'relic' ? 'gold' : 'food';
    const amounts: Record<NodeKind, number> = { tree: 100, berries: 125, gold: 800, stone: 350, sheep: 100, boar: 340, deer: DEER.food, relic: 1, shoreFish: 200, deepFish: 225 };
    nodes.push({ entity: 'resource', id: 1000 + nodes.length, kind, resource, x, y, amount: amounts[kind], variant: Math.floor(random() * 8), hp: kind === 'boar' ? 75 : kind === 'deer' ? DEER.hp : kind === 'sheep' ? 7 : undefined, owner, destination: null, target: null, cooldown: 0 });
    occupied.add(tile);
  }
  function cluster(kind: NodeKind, cx: number, cy: number, n: number) {
    for (let i = 0; i < n; i++) add(kind, cx + i % 3, cy + Math.floor(i / 3));
  }
  bases.forEach((b, index) => {
    cluster('berries', b.x - 7, b.y - 6, 6);
    cluster('gold', b.x + 7, b.y - 7, 7);
    cluster('stone', b.x + 8, b.y + 5, 5);
    for (let i = 0; i < 4; i++) add('sheep', b.x - 3 + i % 2, b.y + 3 + Math.floor(i / 2), kind === 'nomad' ? 0 : (index + 1) as 1 | 2);
    cluster('sheep', b.x - 10, b.y + 8, 4);
    add('boar', b.x + 5, b.y - 9); add('boar', b.x - 9, b.y + 6);
    cluster('deer', b.x - 13, b.y - 9, 4);
  });
  // Find bounded land positions; islands may require transports to collect relics.
  for (const p of [[.44,.18],[.57,.35],[.4,.66],[.63,.82],[.52,.5]]) {
    const x = Math.floor(size * p[0]), y = Math.floor(size * p[1]);
    search: for (let r = 0; r < size; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy, tile = ny * size + nx;
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || nx < 2 || ny < 2 || nx >= size - 2 || ny >= size - 2 || [2,3].includes(terrain[tile]) || occupied.has(tile)) continue;
      const before = nodes.length; add('relic', nx, ny); if (nodes.length > before) break search;
    }
  }
  for (let i = 0; i < 12; i++) cluster(i % 3 ? 'gold' : 'stone', 5 + random() * (size - 12), 5 + random() * (size - 12), 4);
  const groves: number[][] = [];
  for (const b of bases) groves.push([b.x - 9, b.y - 14, 6], [b.x + 9, b.y + 13, 6], [b.x + 13, b.y - 11, 5]);
  for (let i = 0; i < (kind === 'blackForest' ? 70 : 22); i++) groves.push([random() * size, random() * size, kind === 'blackForest' ? 6 + random() * 5 : 3 + random() * 5]);
  for (const [cx, cy, radius] of groves) for (let y = Math.floor(cy - radius); y <= cy + radius; y++) for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
    if (Math.hypot(x - cx, y - cy) > radius || random() < .16 || bases.some(b => Math.hypot(x - b.x, y - b.y) < 9)) continue;
    // Keep crossings and a connecting central corridor open on every seed.
    if (Math.abs(y - size / 2) < 3 || kind === 'rivers' && Math.abs(x - size / 2) < 8) continue;
    if (nodes.some(n => n.kind !== 'tree' && Math.hypot(n.x - x, n.y - y) < 2.5)) continue;
    add('tree', x, y);
  }
  for (let y = 3; y < size - 3; y++) for (let x = 3; x < size - 3; x++) if (terrain[y * size + x] === 2) {
    const shore = [[0,1],[0,-1],[1,0],[-1,0]].some(([dx,dy]) => ![2,3].includes(terrain[(y+dy)*size+x+dx]));
    if (shore ? random() < .12 : x % 5 === 0 && y % 5 === 0 && random() < .65) add(shore ? 'shoreFish' : 'deepFish', x, y);
  }
  return { terrain, nodes, bases };
}
