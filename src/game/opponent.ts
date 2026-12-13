import { BUILDINGS, CIVILIZATIONS, TECHS, UNITS } from './data';
import type { Game } from './engine';
import type { BuildingKind, Point, Resource, Tech, Unit, UnitKind } from './types';

export function updateAI(game: Game) {
  const p = game.state.players[2], bs = game.buildings(2), villagers = game.units(2).filter(u => u.kind === 'villager');
  const town = bs.find(b => b.kind === 'townCenter');
  const has = (kind: BuildingKind) => bs.some(b => b.kind === kind);
  const build = (kind: BuildingKind, near?: Point) => {
    const worker = villagers.filter(v => !v.garrisonedIn && v.order.type !== 'build').sort((a, b) => Number(a.order.type !== 'idle') - Number(b.order.type !== 'idle'))[0];
    if (!worker || !game.canAfford(game.cost('building', kind, 2), 2)) return false;
    const center = near ?? town ?? worker, half = BUILDINGS[kind].size / 2;
    for (let r = 3; r < 22; r += 2) for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8, x = Math.floor(center.x + Math.cos(angle) * r - half) + half, y = Math.floor(center.y + Math.sin(angle) * r - half) + half;
      // Preserve a walkable lane around production buildings. Packing houses
      // edge-to-edge can otherwise trap every newly trained villager.
      if (kind !== 'farm' && game.buildings(2).some(b => b.kind !== 'farm' && Math.abs(b.x-x) < (BUILDINGS[b.kind].size+BUILDINGS[kind].size)/2+1 && Math.abs(b.y-y) < (BUILDINGS[b.kind].size+BUILDINGS[kind].size)/2+1)) continue;
      if (!game.canPlace(kind, x, y, 2)) return typeof game.place(kind, x, y, [worker.id], 2) !== 'string';
    }
    return false;
  };
  if (!town) { if (villagers.length && p.age >= 3) build('townCenter'); return; }
  // Resume unfinished construction if a builder has been killed or diverted.
  const orphan = bs.find(b => b.progress < 1 && !villagers.some(v => v.order.type === 'build' && v.order.target === b.id));
  if (orphan) { const worker = villagers.find(v => !v.garrisonedIn && v.order.type !== 'build'); if (worker) game.setOrder(worker, { type: 'build', target: orphan.id }); }
  const gatherers = { food: 0, wood: 0, gold: 0, stone: 0 };
  for (const v of villagers) if (v.order.type === 'gather' || v.order.type === 'return') {
    const target = game.get(v.order.type === 'return' ? v.order.resume : v.order.target);
    if (target?.entity === 'resource') gatherers[target.resource]++; else if (target?.entity === 'building' && target.kind === 'farm') gatherers.food++;
  }
  const shares: Record<Resource, number> = p.age === 1 ? { food: .62, wood: .38, gold: 0, stone: 0 } : p.age === 2 ? { food: .48, wood: .32, gold: .2, stone: 0 } : { food: .43, wood: .27, gold: .23, stone: .07 };
  for (const v of villagers) if (!v.garrisonedIn && v.order.type === 'idle') {
    const resources = (Object.keys(shares) as Resource[]).sort((a, b) => shares[b] * villagers.length - gatherers[b] - (shares[a] * villagers.length - gatherers[a]));
    for (const r of resources) {
      const target = game.nearestResource(v, r);
      if (target) { game.setOrder(v, { type: 'gather', target: target.id }); gatherers[r]++; break; }
    }
  }
  if (game.capacity(2) - game.reservedPopulation(2) < 3 && game.capacity(2) < game.state.options.populationLimit && !bs.some(b => b.kind === 'house' && b.progress < 1)) build('house');
  if (!has('lumberCamp')) {
    const tree = game.state.nodes.filter(n => n.kind === 'tree' && n.amount > 0).sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0];
    build('lumberCamp', tree);
  } else if (!has('mill') && villagers.length >= 6) {
    const food = game.state.nodes.filter(n => n.kind === 'berries').sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0];
    build('mill', food);
  } else if (p.age >= 2 && !has('miningCamp')) {
    const gold = game.state.nodes.filter(n => n.kind === 'gold').sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0]; build('miningCamp', gold);
  }
  const workerTarget = p.age === 1 ? 22 : p.age === 2 ? 32 : p.age === 3 ? 48 : 60;
  if (!town.queue.length && villagers.length < workerTarget) game.train(town.id, 'villager');
  const nextAge: Tech | null = p.age === 1 ? 'feudal' : p.age === 2 ? 'castleAge' : p.age === 3 ? 'imperialAge' : null;
  if (nextAge && villagers.length >= workerTarget - 2 && !p.research.includes(nextAge)) game.research(town.id, nextAge);
  if (p.age >= 2) {
    for (const kind of ['barracks', 'archery', 'blacksmith', 'stable', 'market'] as BuildingKind[]) if (!has(kind)) { build(kind); break; }
  } else if (villagers.length > 16 && !has('barracks')) build('barracks');
  if (p.age >= 3) for (const kind of ['siegeWorkshop', 'monastery', 'university', 'castle'] as BuildingKind[]) if (!has(kind)) { build(kind); break; }
  // Farms replace exhausted natural food. One worker is reserved per farm.
  const nearbyFood = game.state.nodes.filter(n => n.resource === 'food' && n.amount > 0 && Math.hypot(n.x-town.x,n.y-town.y) < 19).reduce((sum, n) => sum + n.amount, 0);
  const farms = bs.filter(b => b.kind === 'farm');
  if (has('mill') && nearbyFood < villagers.length * 35 && farms.length < Math.ceil(villagers.length * shares.food) && !farms.some(b => b.progress < 1)) build('farm', town);
  const urgentAge = nextAge && villagers.length >= workerTarget && p.resources.food < game.cost('tech', nextAge, 2).food!;
  for (const b of bs) if (b.progress === 1 && !b.queue.length) {
    const research: Tech[] = b.kind === 'townCenter' ? ['loom', 'wheelbarrow', 'handCart'] : b.kind === 'lumberCamp' ? ['doubleBitAxe', 'bowSaw', 'twoManSaw'] : b.kind === 'mill' ? ['horseCollar', 'heavyPlow', 'cropRotation'] : b.kind === 'miningCamp' ? ['goldMining', 'goldShaftMining'] :
      b.kind === 'barracks' ? ['manAtArms', 'pikeman', 'halberdier'] : b.kind === 'archery' ? ['crossbowman', 'arbalester', 'eliteSkirmisher'] : b.kind === 'stable' ? ['bloodlines', 'cavalier', 'paladin', 'lightCavalry', 'husbandry'] : b.kind === 'blacksmith' ? ['fletching', 'forging', 'scaleMailArmor', 'scaleBardingArmor', 'bodkinArrow', 'ironCasting', 'chainBardingArmor', 'bracer'] : b.kind === 'siegeWorkshop' ? ['cappedRam', 'siegeRam', 'onager'] : [];
    if (!urgentAge) for (const tech of research) if (!p.techs.includes(tech) && p.age >= TECHS[tech].age && !game.research(b.id, tech)) break;
    if (b.queue.length || p.age < 2 || urgentAge && game.units(2).filter(u => u.kind !== 'villager').length > 8) continue;
    const kind: UnitKind | null = b.kind === 'barracks' ? 'spearman' : b.kind === 'archery' ? 'archer' : b.kind === 'stable' ? p.age >= 3 ? 'knight' : 'scout' : b.kind === 'siegeWorkshop' ? game.units(2).filter(u => (UNITS[u.kind].base ?? u.kind) === 'ram').length < 3 ? 'ram' : 'mangonel' : b.kind === 'castle' ? p.age === 4 ? 'trebuchet' : CIVILIZATIONS[p.civilization].unique : null;
    if (kind) game.train(b.id, kind);
  }
  if (game.state.time >= game.state.ai.nextRaid) {
    const soldiers = game.units(2).filter(u => u.kind !== 'villager' && u.kind !== 'monk' && !u.garrisonedIn), target = game.buildings(1).find(b => b.kind === 'townCenter') ?? game.buildings(1)[0] ?? game.units(1)[0];
    if (target && soldiers.length >= (game.state.difficulty === 'relaxed' ? 10 : 6)) {
      soldiers.forEach(u => game.setOrder(u, { type: 'attackMove', x: target.x, y: target.y }));
      game.state.ai.raids++; game.notify('An enemy war party is advancing.', 'warning', target);
    }
    game.state.ai.nextRaid = game.state.time + (game.state.difficulty === 'relaxed' ? 240 : game.state.difficulty === 'veteran' ? 90 : 150);
  }
}
