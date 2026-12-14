import { BUILDINGS } from './data';
import type { Game } from './engine';
import { isDropoff } from './rules';
import { explore } from './scouting';
import type { Building, BuildingKind, Point, Unit } from './types';

type Material = 'wood' | 'stone';
type Build = (kind: BuildingKind, near?: Point, worker?: Unit) => boolean;
const materials: Material[] = ['wood', 'stone'];
const camps: Record<Material, BuildingKind> = { wood: 'lumberCamp', stone: 'miningCamp' };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** An economic recovery policy, using ordinary paid construction and worker orders. */
export function recoverTown(game: Game, build: Build): void {
  const workers = game.units(2).filter(u => u.kind === 'villager' && !u.garrisonedIn);
  if (!workers.length) return;
  const p = game.state.players[2], cost = game.cost('building', 'townCenter', 2);
  if (game.canAfford(cost, 2) && build('townCenter')) return;
  const need: Record<Material, number> = { wood: Math.max(0, (cost.wood ?? 0) - p.resources.wood), stone: Math.max(0, (cost.stone ?? 0) - p.resources.stone) };
  const buildings = game.buildings(2);
  const reachable = (v: Unit, b: Building) => game.canReach(v, b, .85, BUILDINGS[b.kind].size / 2);
  const dropoff = (v: Unit, r: Material) => buildings.some(b => isDropoff({ ...v, carryKind: r }, b) && reachable(v, b));
  const pending = (v: Unit, r: Material) => buildings.find(b => b.kind === camps[r] && b.progress < 1 && reachable(v, b));
  // A missing mine is part of the wood budget. Even a discounted Town
  // Center may need new lumber income before its stone can be collected.
  if (need.stone > 0 && !workers.some(v => dropoff(v, 'stone') || pending(v, 'stone'))) need.wood = Math.max(need.wood, (cost.wood ?? 0) + (game.cost('building', 'miningCamp', 2).wood ?? 0) - p.resources.wood);
  const building = (v: Unit) => {
    const b = v.order.type === 'build' ? game.get(v.order.target) : undefined;
    return b?.entity === 'building' && b.owner === 2 && b.hp > 0 && b.progress < 1;
  };
  // Preserve builders already working on paid foundations, including camps
  // whose first builder was subsequently killed or redirected.
  let free = workers.filter(v => !building(v));
  for (const r of materials.filter(r => need[r] > 0)) {
    const orphan = buildings.find(b => b.kind === camps[r] && b.progress < 1 && !workers.some(v => v.order.type === 'build' && v.order.target === b.id));
    if (!orphan) continue;
    const v = [...free].sort((a, b) => distance(a, orphan) - distance(b, orphan)).find(v => reachable(v, orphan));
    if (v) { game.setOrder(v, { type: 'build', target: orphan.id }); free = free.filter(u => u !== v); }
  }
  const sources = new Map(free.map(v => [v.id, { wood: need.wood > 0 ? game.nearestResource(v, 'wood') : undefined, stone: need.stone > 0 ? game.nearestResource(v, 'stone') : undefined }]));
  const support = new Map(free.map(v => [v.id, { wood: dropoff(v, 'wood'), stone: dropoff(v, 'stone') }]));
  for (const r of materials.filter(r => need[r] > 0)) {
    const candidate = free.filter(v => sources.get(v.id)![r] && !support.get(v.id)![r] && !pending(v, r))
      .sort((a, b) => distance(a, sources.get(a.id)![r]!) - distance(b, sources.get(b.id)![r]!))[0];
    if (!candidate) continue;
    // Spending the last wood on a mine must not remove the only way to pay
    // for the Lumber Camp that is still needed to bootstrap wood income.
    const woodSupport = workers.some(v => dropoff(v, 'wood') || pending(v, 'wood'));
    const reserve = r === 'stone' && !woodSupport ? game.cost('building', 'lumberCamp', 2).wood ?? 0 : 0;
    if (p.resources.wood >= (game.cost('building', camps[r], 2).wood ?? 0) + reserve && build(camps[r], sources.get(candidate.id)![r], candidate)) return;
  }
  const job = (v: Unit): Material | null => {
    const target = v.order.type === 'gather' ? game.get(v.order.target) : v.order.type === 'return' ? game.get(v.order.resume) : undefined;
    const resource = target?.entity === 'resource' ? target.resource : v.order.type === 'return' ? v.carryKind : null;
    return resource === 'wood' || resource === 'stone' ? resource : null;
  };
  const canWork = (v: Unit, r: Material) => need[r] > 0 && support.get(v.id)![r] && (!!sources.get(v.id)![r] || job(v) === r);
  const active = free.filter(v => materials.some(r => canWork(v, r))), available = materials.filter(r => active.some(v => canWork(v, r)));
  const quota: Record<Material, number> = { wood: 0, stone: 0 };
  if (available.length === 1) quota[available[0]] = active.length;
  else if (available.length === 2) {
    quota.wood = active.length === 1 ? Number(need.wood >= need.stone) : Math.max(1, Math.min(active.length - 1, Math.round(active.length * need.wood / (need.wood + need.stone))));
    quota.stone = active.length - quota.wood;
  }
  const assigned = new Set<number>();
  // Keep productive routes and partially delivered loads instead of resetting
  // every worker's path on each AI think.
  for (const v of active) {
    const r = job(v);
    if (r && quota[r] > 0 && canWork(v, r)) { quota[r]--; assigned.add(v.id); }
  }
  for (const v of free.filter(v => !assigned.has(v.id))) {
    const r = [...available].filter(r => support.get(v.id)![r] && sources.get(v.id)![r]).sort((a, b) => quota[b] - quota[a] || need[b] - need[a])[0];
    if (r) { game.setOrder(v, { type: 'gather', target: sources.get(v.id)![r]!.id }); quota[r]--; assigned.add(v.id); continue; }
    const foundation = materials.filter(r => need[r] > 0).map(r => pending(v, r)).find(b => !!b);
    if (foundation) { game.setOrder(v, { type: 'build', target: foundation.id }); assigned.add(v.id); }
  }
  const waiting = free.filter(v => !assigned.has(v.id));
  // Search known frontiers when a deposit or a usable foundation is missing.
  // No hidden resource or enemy coordinates are used to choose this route.
  const leader = waiting.find(v => v.order.type === 'move') ?? waiting.find(v => v.order.type === 'idle') ?? waiting[0];
  if (leader) {
    if (leader.order.type !== 'move' || !leader.path.length && leader.pathTimer > 0) explore(game, leader);
    if (!need.wood && !need.stone) for (const v of waiting) if (v !== leader && v.order.type === 'idle' && distance(v, leader) > 2) game.setOrder(v, { type: 'move', x: leader.x, y: leader.y });
  }
}
