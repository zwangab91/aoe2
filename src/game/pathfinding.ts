import type { Point } from './types';

class MinHeap {
  values: { index: number; score: number }[] = [];
  push(index: number, score: number) {
    const value = { index, score };
    let i = this.values.length;
    this.values.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.values[parent].score <= score) break;
      this.values[i] = this.values[parent]; i = parent;
    }
    this.values[i] = value;
  }
  pop(): number {
    const top = this.values[0];
    const tail = this.values.pop()!;
    if (this.values.length) {
      let i = 0;
      while (i * 2 + 1 < this.values.length) {
        let child = i * 2 + 1;
        if (child + 1 < this.values.length && this.values[child + 1].score < this.values[child].score) child++;
        if (this.values[child].score >= tail.score) break;
        this.values[i] = this.values[child]; i = child;
      }
      this.values[i] = tail;
    }
    return top.index;
  }
}

/** Grid A* with diagonal corner checks and an optional interaction radius. */
export function findPath(size: number, blocked: Uint8Array, start: Point, target: Point, range = .65, footprint = 0): Point[] {
  const sx = Math.floor(start.x), sy = Math.floor(start.y);
  if (sx < 0 || sy < 0 || sx >= size || sy >= size) return [];
  const distance = (x: number, y: number) => Math.hypot(Math.max(0, Math.abs(x + .5 - target.x) - footprint), Math.max(0, Math.abs(y + .5 - target.y) - footprint));
  // A point close to a tile corner can lie outside every tile center's radius.
  // In that case reach its walkable tile, then finish at the actual point.
  const tx = Math.floor(target.x), ty = Math.floor(target.y);
  const exactPoint = footprint === 0 && distance(tx, ty) > range && tx >= 0 && ty >= 0 && tx < size && ty < size && !blocked[ty * size + tx];
  if (distance(sx, sy) <= range) return [];
  if (exactPoint && sx === tx && sy === ty) return [{ ...target }];
  const open = new MinHeap();
  const scores = new Float32Array(size * size).fill(Infinity);
  const parent = new Int32Array(size * size).fill(-1);
  const closed = new Uint8Array(size * size);
  const first = sy * size + sx;
  scores[first] = 0; open.push(first, distance(sx, sy));
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  while (open.values.length) {
    const current = open.pop();
    if (closed[current]) continue;
    closed[current] = 1;
    const x = current % size, y = Math.floor(current / size);
    if (distance(x, y) <= range || exactPoint && x === tx && y === ty) {
      const result: Point[] = [];
      for (let cursor = current; cursor !== first && cursor !== -1; cursor = parent[cursor]) result.push({ x: cursor % size + .5, y: Math.floor(cursor / size) + .5 });
      result.reverse();
      if (exactPoint && x === tx && y === ty) result.push({ ...target });
      return result;
    }
    for (const [dx, dy] of directions) {
      const nx = x + dx, ny = y + dy, next = ny * size + nx;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size || blocked[next] || closed[next]) continue;
      if (dx && dy && (blocked[y * size + nx] || blocked[ny * size + x])) continue;
      const score = scores[current] + (dx && dy ? Math.SQRT2 : 1);
      if (score >= scores[next]) continue;
      scores[next] = score; parent[next] = current;
      open.push(next, score + Math.max(0, distance(nx, ny) - range));
    }
  }
  return [];
}
