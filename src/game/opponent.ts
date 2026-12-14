import { isFireShip } from './naval-fire';
import { recoverTown } from './ai-recovery';
import { baseThreats, counterResearch, counterUnit, defendBase, visibleMilitary } from './ai-counters';
import { shelterEconomy } from './ai-shelter';
import { BUILDINGS, CIVILIZATIONS, TECHS, UNITS } from './data';
import { cargoCapacity, isMonk, isMountedArcher, isShip, populationBonus, resolvedUnit, unitRequirement, unitStats } from './rules';
import { approachTarget, explore, explorationLanding, explorationTarget, knownTargets, updateScout } from './scouting';
import type { Game } from './engine';
import type { BuildingKind, Point, Resource, Tech, Unit, UnitKind } from './types';

export function updateAI(game: Game) {
  const seen = visibleMilitary(game), nearbyThreats = baseThreats(game, seen);
  shelterEconomy(game, seen);
  // Keep the existing scout, but do not take a fresh defender away from a raid.
  if (!nearbyThreats.length || game.units(2).some(u => u.id === game.state.ai.scout && !u.garrisonedIn)) updateScout(game);
  else game.state.ai.scout = null;
  const defenders = defendBase(game, nearbyThreats);
  const p = game.state.players[2], bs = game.buildings(2), villagers = game.units(2).filter(u => u.kind === 'villager');
  const town = bs.find(b => b.kind === 'townCenter');
  const available = (kind: BuildingKind) => !CIVILIZATIONS[p.civilization].unavailableBuildings?.includes(kind);
  const has = (kind: BuildingKind) => bs.some(b => b.kind === kind);
  const build = (kind: BuildingKind, near?: Point, preferred?: Unit) => {
    const workers = villagers.filter(v => !v.garrisonedIn && !v.shelter && v.order.type !== 'build');
    const worker = preferred && workers.includes(preferred) ? preferred : workers.sort((a, b) => Number(a.order.type !== 'idle') - Number(b.order.type !== 'idle'))[0];
    if (!worker || !game.canAfford(game.cost('building', kind, 2), 2)) return false;
    const center = near ?? town ?? worker, half = BUILDINGS[kind].size / 2;
    for (let r = 3; r < 22; r += 2) for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8, x = Math.floor(center.x + Math.cos(angle) * r - half) + half, y = Math.floor(center.y + Math.sin(angle) * r - half) + half;
      // Preserve a walkable lane around production buildings. Packing houses
      // edge-to-edge can otherwise trap every newly trained villager.
      if (kind !== 'farm' && game.buildings(2).some(b => b.kind !== 'farm' && Math.abs(b.x-x) < (BUILDINGS[b.kind].size+BUILDINGS[kind].size)/2+1 && Math.abs(b.y-y) < (BUILDINGS[b.kind].size+BUILDINGS[kind].size)/2+1)) continue;
      if (!game.canPlace(kind, x, y, 2) && game.canReach(worker,{x,y},.85,half)) return typeof game.place(kind, x, y, [worker.id], 2) !== 'string';
    }
    return false;
  };
  if (!town) { if (game.state.options.mode !== 'suddenDeath') recoverTown(game, build); return; }
  if (town.progress < 1) {
    for (const worker of villagers) if (!worker.garrisonedIn && !worker.shelter && (worker.order.type !== 'build' || worker.order.target !== town.id)) game.setOrder(worker, { type: 'build', target: town.id });
    return;
  }
  // An observed attack can buy an affordable counter before optional spending.
  // Busy queues remain intact; do not consume housing/construction funds when full.
  if (nearbyThreats.length) for (const b of bs) if (b.progress === 1 && !b.queue.length && game.reservedPopulation(2) < game.capacity(2)) {
    const counter = counterUnit(game, b.kind, nearbyThreats);
    if (counter) game.train(b.id, counter);
  }
  // Resume unfinished construction if a builder has been killed or diverted.
  const orphan = bs.find(b => b.kind !== 'fishTrap' && b.progress < 1 && !villagers.some(v => v.order.type === 'build' && v.order.target === b.id));
  if (orphan) { const worker = villagers.find(v => !v.garrisonedIn && !v.shelter && v.order.type !== 'build'); if (worker) game.setOrder(worker, { type: 'build', target: orphan.id }); }
  const gatherers = { food: 0, wood: 0, gold: 0, stone: 0 };
  for (const v of villagers) if (v.order.type === 'gather' || v.order.type === 'return') {
    const target = game.get(v.order.type === 'return' ? v.order.resume : v.order.target);
    if (target?.entity === 'resource') gatherers[target.resource]++; else if (target?.entity === 'building' && target.kind === 'farm') gatherers.food++;
  }
  const shares: Record<Resource, number> = p.age === 1 ? { food: .62, wood: .38, gold: 0, stone: 0 } : p.age === 2 ? { food: .48, wood: .32, gold: .2, stone: 0 } : { food: .43, wood: .27, gold: .23, stone: .07 };
  for (const v of villagers) if (!v.garrisonedIn && !v.shelter && v.order.type === 'idle') {
    const resources = (Object.keys(shares) as Resource[]).sort((a, b) => shares[b] * villagers.length - gatherers[b] - (shares[a] * villagers.length - gatherers[a]));
    for (const r of resources) {
      const target = game.nearestResource(v, r);
      if (target) { game.setOrder(v, { type: 'gather', target: target.id }); gatherers[r]++; break; }
    }
  }
  if (game.capacity(2) - game.reservedPopulation(2) < 3 && game.capacity(2) < game.state.options.populationLimit + populationBonus(p) && !bs.some(b => b.kind === 'house' && b.progress < 1)) build('house');
  if (!has('lumberCamp')) {
    const tree = game.state.nodes.filter(n => n.kind === 'tree' && n.amount > 0 && game.isVisible(n, 2)).sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0];
    build('lumberCamp', tree);
  } else if (!has('mill') && villagers.length >= 6) {
    const food = game.state.nodes.filter(n => n.kind === 'berries' && game.isVisible(n, 2)).sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0];
    build('mill', food);
  } else if (p.age >= 2 && !has('miningCamp')) {
    const gold = game.state.nodes.filter(n => n.kind === 'gold' && game.isVisible(n, 2)).sort((a, b) => Math.hypot(a.x-town.x,a.y-town.y)-Math.hypot(b.x-town.x,b.y-town.y))[0]; build('miningCamp', gold);
  }
  const workerTarget = p.age === 1 ? 22 : p.age === 2 ? 32 : p.age === 3 ? 48 : 60;
  const navalMap = ['islands','coastal','nomad'].includes(game.state.options.map);
  if (navalMap && villagers.length >= 7 && !has('dock')) build('dock');
  if (navalMap) updateNavy(game, defenders);
  if (!town.queue.length && villagers.length < workerTarget) game.train(town.id, 'villager');
  const nextAge: Tech | null = p.age === 1 ? 'feudal' : p.age === 2 ? 'castleAge' : p.age === 3 ? 'imperialAge' : null;
  if (nextAge && villagers.length >= workerTarget - 2 && !p.research.includes(nextAge)) game.research(town.id, nextAge);
  if (p.age >= 2) {
    for (const kind of ['barracks', 'archery', 'blacksmith', 'stable', 'market'] as BuildingKind[]) if (available(kind) && !has(kind)) { build(kind); break; }
  } else if (villagers.length > 16 && !has('barracks')) build('barracks');
  if (p.age >= 3) for (const kind of ['siegeWorkshop', 'monastery', 'university', 'castle'] as BuildingKind[]) if (available(kind) && !has(kind)) { build(kind); break; }
  // Farms replace exhausted natural food. One worker is reserved per farm.
  const nearbyFood = game.state.nodes.filter(n => n.resource === 'food' && !['deepFish','shoreFish'].includes(n.kind) && n.amount > 0 && game.isVisible(n, 2) && Math.hypot(n.x-town.x,n.y-town.y) < 19).reduce((sum, n) => sum + n.amount, 0);
  const farms = bs.filter(b => b.kind === 'farm');
  const urgentAge = nextAge && villagers.length >= workerTarget && p.resources.food < game.cost('tech', nextAge, 2).food!;
  const infrastructure: BuildingKind[] = p.age >= 2 ? ['miningCamp','barracks','archery','blacksmith','stable','market'] : ['lumberCamp','mill'];
  const needed = infrastructure.find(k => available(k) && !game.buildings(2).some(b => b.kind === k));
  const reserveWood = needed ? game.cost('building',needed,2).wood ?? 0 : 0;
  if (has('mill') && nearbyFood < villagers.length * 35 && farms.length < Math.ceil(villagers.length * shares.food) && !farms.some(b => b.progress < 1) && (gatherers.food === 0 || p.resources.wood >= reserveWood + (game.cost('building', 'farm', 2).wood ?? 0))) build('farm', town);
  const needsTransport = game.state.options.map === 'islands' && p.age >= 2 && !game.units(2).some(u => u.kind === 'transportShip');
  const seekSpies = p.age === 4 && game.state.options.mode !== 'regicide' && game.units(2).filter(u => u.kind !== 'villager' && !u.garrisonedIn && UNITS[u.kind].attack > 0).length >= 6 && p.resources.gold >= (game.cost('tech','spies',2).gold ?? 0) + 400;
  for (const b of bs) if (b.progress === 1 && !b.queue.length) {
    const research: Tech[] = b.kind === 'townCenter' ? ['loom', 'wheelbarrow', 'handCart'] : b.kind === 'lumberCamp' ? ['doubleBitAxe', 'bowSaw', 'twoManSaw'] : b.kind === 'mill' ? ['horseCollar', 'heavyPlow', 'cropRotation'] : b.kind === 'miningCamp' ? ['goldMining', 'goldShaftMining'] :
      b.kind === 'monastery' && game.units(2).some(u => isMonk(u.kind)) ? ['sanctity', 'fervor', 'devotion', 'blockPrinting', 'illumination', 'theocracy', 'faith', 'heresy'] : b.kind === 'barracks' ? ['eagleWarrior', 'eliteEagleWarrior', 'eliteVarangianGuard', 'arson', ...(p.civilization === 'byzantines' ? ['gambesons'] as const : []), 'pikeman', 'halberdier'] : b.kind === 'archery' ? ['crossbowman', 'arbalester', 'eliteSkirmisher', 'heavyMountedCrossbowman', 'cranequins', ...(game.units(2).some(u => isMountedArcher(u.kind)) ? ['parthianTactics'] as const : [])] : b.kind === 'stable' ? ['bloodlines', 'eliteSteppeLancer', 'cavalier', 'paladin', 'lightCavalry', 'husbandry'] : b.kind === 'blacksmith' ? ['fletching', 'forging', 'scaleMailArmor', 'scaleBardingArmor', 'bodkinArrow', 'ironCasting', 'chainBardingArmor', 'bracer'] : b.kind === 'siegeWorkshop' ? ['cappedRam', 'siegeRam', 'onager'] : b.kind === 'castle' ? ['greekFire','logistica','eliteCataphract','warwolf','ordonnanceCompanies','chivalry','conscription','eliteConquistador','inquisition','supremacy','eliteWoadRaider','stronghold','furorCeltica','anarchy','eliteHuskarl','perfusion','atlatl','eliteJaguarWarrior','garlandWars','eliteSamurai','yasama','kataparuto','eliteTeutonicKnight','ironclad','crenellations','marauders','eliteTarkan','atheism','chieftains','eliteBerserk','bogsveigar','nomads','eliteMangudai','drill',...(seekSpies ? ['spies'] as const : [])] : b.kind === 'dock' ? ['fishingLines','warGalley','gillnets','galleon','eliteLongship'] : b.kind === 'university' ? [...(navalMap ? ['careening','clinkerConstruction','dryDock','carvelHull','shipwright', ...(game.units(2).some(u => isFireShip(u.kind)) ? ['siphons', 'incendiaries'] as const : []), ...(p.civilization === 'aztecs' ? ['siegeEngineers', 'chemistry'] as const : [])] as Tech[] : []), ...(bs.some(t => t.kind === 'tower') ? ['arrowslits'] as const : [])] : [];
    if (!urgentAge && p.resources.wood >= reserveWood && (!needsTransport || b.kind !== 'dock')) for (const tech of [...counterResearch(game, b.kind, seen), ...research]) if (!p.techs.includes(tech) && p.age >= TECHS[tech].age && !game.research(b.id, tech)) break;
    if (b.queue.length || p.age < 2 || urgentAge && game.units(2).filter(u => u.kind !== 'villager').length > 8) continue;
    const mountedArcher: UnitKind = ['japanese', 'mongols'].includes(p.civilization) ? 'cavalryArcher' : 'mountedCrossbowman';
    const kind: UnitKind | null = counterUnit(game, b.kind, seen) ?? (b.kind === 'barracks' ? p.civilization === 'aztecs' ? 'eagleScout' : ['byzantines', 'vikings'].includes(p.civilization) && p.age >= 3 ? 'varangianGuard' : p.civilization === 'goths' && p.techs.includes('anarchy') ? 'huskarl' : 'spearman' : b.kind === 'archery' ? p.age >= 3 && game.state.ai.raids % 2 && !unitRequirement(resolvedUnit(mountedArcher, p), p) ? mountedArcher : 'archer' : b.kind === 'stable' ? p.civilization === 'aztecs' ? 'xolotlWarrior' : p.civilization === 'huns' && p.techs.includes('marauders') ? 'tarkan' : p.age >= 3 ? p.civilization === 'mongols' && game.state.ai.raids % 2 === 0 ? 'steppeLancer' : 'knight' : 'scout' : b.kind === 'siegeWorkshop' ? game.units(2).filter(u => (UNITS[u.kind].base ?? u.kind) === 'ram').length < 3 ? 'ram' : 'mangonel' : b.kind === 'monastery' && game.units(2).filter(u => isMonk(u.kind)).length < 2 ? p.civilization === 'spanish' ? 'missionary' : 'monk' : b.kind === 'castle' ? p.age === 4 && (!['spanish', 'celts', 'goths', 'aztecs', 'japanese', 'teutons', 'huns', 'vikings', 'mongols'].includes(p.civilization) || game.units(2).filter(u => u.kind === 'trebuchet').length < 2) ? 'trebuchet' : CIVILIZATIONS[p.civilization].unique : b.kind === 'dock' && game.units(2).filter(u => isShip(u.kind) && UNITS[u.kind].attack > 0).length < 10 ? p.civilization === 'vikings' && p.age >= 3 ? p.age === 4 && game.units(2).filter(u => u.kind === 'catapultGalleon').length < 2 ? 'catapultGalleon' : 'longship' : p.civilization === 'aztecs' && p.age === 4 && game.units(2).filter(u => u.kind === 'catapultGalleon').length < 2 ? 'catapultGalleon' : ['byzantines', 'goths', 'huns'].includes(p.civilization) && p.age === 4 && game.units(2).filter(u => u.kind === 'dromon').length < 2 ? 'dromon' : (['galley', 'fireGalley', 'hulk'] as const)[game.state.ai.raids % 3] : null);
    const holdingForTransport = needsTransport && (b.kind === 'dock' || game.units(2).filter(u => !isShip(u.kind) && u.kind !== 'villager').length >= 6);
    if (kind && !holdingForTransport && p.resources.wood - (game.cost('unit',kind,2).wood ?? 0) >= reserveWood) game.train(b.id, kind);
  }
  if (game.state.time >= game.state.ai.nextRaid) {
    const soldiers = game.units(2).filter(u => u.id !== game.state.ai.scout && !defenders.has(u.id) && u.kind !== 'villager' && UNITS[u.kind].attack > 0 && !isShip(u.kind) && !u.garrisonedIn && u.order.type !== 'board'), target = knownTargets(game)[0];
    if (target && soldiers.length >= (game.state.difficulty === 'relaxed' ? 10 : 6)) {
      const marchers = soldiers.filter(u => { const point = approachTarget(game, u, target); if (!point) return false; game.setOrder(u, { type: 'attackMove', ...point }); return true; });
      if (marchers.length) { game.state.ai.raids++; if (marchers.some(u => game.isVisible(u))) game.notify('An enemy war party is advancing.', 'warning', target); }
    } else if (!target && soldiers.length >= 3) {
      const groups: { origin: Point; frontier: Point | null }[] = [];
      for (const u of soldiers.filter(u => u.order.type === 'idle')) {
        let group = groups.find(g => Math.hypot(g.origin.x-u.x, g.origin.y-u.y) < 12);
        if (!group) { group = { origin: { x: u.x, y: u.y }, frontier: explorationTarget(game, u) }; groups.push(group); }
        if (group.frontier) game.setOrder(u, { type: 'attackMove', ...group.frontier });
      }
    }
    game.state.ai.nextRaid = game.state.time + (!target ? 30 : game.state.difficulty === 'relaxed' ? 240 : game.state.difficulty === 'veteran' ? 90 : 150);
  }
}

function updateNavy(game: Game, defenders: ReadonlySet<number>) {
  const p = game.state.players[2], units = game.units(2), dock = game.buildings(2).find(b => b.kind === 'dock' && b.progress === 1), town = game.buildings(2).find(b => b.kind === 'townCenter');
  if (!dock || !town) return;
  const fishing = units.filter(u => u.kind === 'fishingShip'), transports = units.filter(u => u.kind === 'transportShip');
  for (const boat of fishing) if (boat.order.type === 'idle') {
    const fish = game.nearestResource(boat,'food');
    if (fish) game.setOrder(boat,{type:'gather',target:fish.id});
    else {
      let building = false;
      if (p.age >= 2 && game.canAfford({wood:100},2)) search: for (let r = 3; r < 14; r+=2) for (let i=0;i<16;i++) {
        const x = Math.floor(dock.x+Math.cos(i*Math.PI/8)*r)+.5, y = Math.floor(dock.y+Math.sin(i*Math.PI/8)*r)+.5;
        if (!game.canPlace('fishTrap',x,y,2) && game.canReach(boat,{x,y},1)) { building = typeof game.place('fishTrap',x,y,[boat.id],2) !== 'string'; break search; }
      }
      if (!building) explore(game, boat);
    }
  }
  if (!dock.queue.length) {
    if (fishing.length < (p.age === 1 ? 4 : 6)) game.train(dock.id,'fishingShip');
    else if (game.state.options.map === 'islands' && p.age >= 2 && transports.length < 1) game.train(dock.id,'transportShip');
  }
  const targets = knownTargets(game), enemyTown = targets.find(e => e.entity === 'memory');
  for (const ship of transports) {
    if (ship.order.type === 'unload') continue;
    const waiting = units.filter(u => u.order.type === 'board' && u.order.target === ship.id);
    const mission = [...waiting, ...units.filter(u => ship.cargo.includes(u.id))].flatMap(u => u.orders).find(o => o.type === 'attackMove');
    const destination = mission?.type === 'attackMove' ? mission : enemyTown ?? explorationLanding(game, ship, town);
    if (!destination) { if (!ship.cargo.length && ship.order.type === 'idle') explore(game, ship); continue; }
    if (ship.cargo.length && (ship.cargo.length >= cargoCapacity(ship.kind,p) || !waiting.length)) { game.unloadAt(ship,destination); continue; }
    if (!ship.cargo.length && !waiting.length) {
      const landing = game.landingPoint(ship,town); if (!landing) continue;
      if (Math.hypot(ship.x-landing.water.x,ship.y-landing.water.y) > .5 && (ship.order.type !== 'move' || Math.hypot(ship.order.x-landing.water.x, ship.order.y-landing.water.y) > .1)) game.setOrder(ship,{type:'move',...landing.water});
      const troops = units.filter(u => u.id !== game.state.ai.scout && !defenders.has(u.id) && u.kind !== 'villager' && UNITS[u.kind].attack > 0 && !isShip(u.kind) && !u.garrisonedIn && u.order.type !== 'board' && Math.hypot(u.x-town.x,u.y-town.y)<24).slice(0,cargoCapacity(ship.kind,p));
      if (troops.length >= 3) for (const u of troops) { game.setOrder(u,{type:'board',target:ship.id}); game.setOrder(u,{type:'attackMove',x:destination.x,y:destination.y},true); }
    }
  }
  for (const ship of units.filter(u => isShip(u.kind) && UNITS[u.kind].attack > 0 && u.order.type === 'idle')) {
    const range = unitStats(ship.kind, p).range, siege = range >= 10;
    const target = targets.filter(e => e.entity === 'unit' ? isShip(e.kind) : (e.kind === 'dock' || siege) && game.canReach(ship,e,range,BUILDINGS[e.kind].size/2))
      .sort((a,b) => (siege ? Number(a.entity !== 'memory')-Number(b.entity !== 'memory') : 0) || Math.hypot(ship.x-a.x,ship.y-a.y)-Math.hypot(ship.x-b.x,ship.y-b.y))[0];
    const live = target ? game.get(target.id) : undefined;
    if (live && game.isVisible(live, 2)) game.setOrder(ship,{type:'attack',target:live.id});
    else if (!explore(game, ship, true) && enemyTown) { const coast = game.landingPoint(ship, enemyTown); if (coast) game.setOrder(ship,{type:'attackMove',...coast.water}); }
  }
}
