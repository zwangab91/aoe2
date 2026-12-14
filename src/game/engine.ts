import { hasSinkingBlast, isFireShip, SIPHON_BURST, SINKING_BLAST, unitCharge } from './naval-fire';
import { NOMAD_RESOURCES, nomadVillagers, completeNomadTown, updateNomadBonus } from './nomad';
import { BERSERK_REGEN_PER_SECOND, LONGSHIP_SECONDARY_ATTACKS } from './vikings';
import { initializeMode, updateScenario, scenarioWinner, SCENARIOS } from './scenarios';
import { AGE_NAMES, BUILDINGS, DEFAULT_OPTIONS, STARTING_RESOURCES, TECHS, UNITS } from './data';
import { generateMap, generateRandomMap, terrainAt } from './map';
import { findPath } from './pathfinding';
import { grantFreeTechnologies, constructionRate, isMonk, productionRate, adjustedCost, attackDamage, buildingStats, buildingRequirement, canBoard, isRam, carryCapacity, cargoCapacity, canGather, isDropoff, isInfantry, isMechanical, isShip, farmFood, gatherRate, isGatherable, refreshStats, resolvedUnit, upgradedUnit, techRequirement, unitRequirement, unitStats, trebuchetSetupTime, isGate } from './rules';
import { updateAI } from './opponent';
import { conversionTime } from './conversion';
import { combatGoldRate } from './combat-income';
import { tributeRate } from './rules';
import { spiesGold, TREASON_GOLD, TREASON_SECONDS } from './intelligence';
import { DEER, updateDeer, animalLineClear } from './deer';
import { commandHerd, moveAnimal, stopHerd } from './animal-movement';
import { isLandCarrier } from './rules';
import { isTowerWall, towerCrossings, validTowerUnload } from './siege-tower';
import { readSave } from './save';
import { entityVisible, fogFor, pointExplored, pointVisible, rememberBuildings } from './visibility';
import { buildingVolley, canGarrisonKind, garrisonCapacity, garrisonHealRate, garrisonProfile, healingRange, unitHasProducer } from './rules';
import { classDamage, combatStats } from './rules';
import { populationBonus, researchTime, relicGoldRate, standardVictoryDuration } from './rules';
import { BUILDING_WEAPONS, UNIT_VOLLEYS, UNIT_WEAPONS } from './ranged-data';
import type { RangedWeapon } from './ranged-data';
import { interceptPoint, projectilePosition, randomShot, segmentHitsBox, segmentHitsCircle, unitRadius } from './projectiles';
import type { Building, BuildingKind, Civilization, Cost, Difficulty, Entity, Formation, GameState, MatchOptions, Order, Owner, Player, Point, Projectile, Resource, ResourceNode, Stance, Tech, Unit, UnitKind } from './types';

const emptyStockpile = () => ({ food: 0, wood: 0, gold: 0, stone: 0 });
const newPlayer = (civilization: Civilization): Player => ({ resources: { ...STARTING_RESOURCES }, age: 1, techs: [], research: [], gathered: emptyStockpile(), kills: 0, lost: 0, civilization, resigned: false });
export const entityDistance = (a: Point, b: Entity): number => {
  const half = b.entity === 'building' ? BUILDINGS[b.kind].size / 2 : 0;
  return Math.hypot(Math.max(0, Math.abs(a.x - b.x) - half), Math.max(0, Math.abs(a.y - b.y) - half));
};
const isAlive = (e: Entity): boolean => e.entity === 'resource' ? e.amount > 0 : e.hp > 0;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export class Game {
  /** Server rooms disable the scripted opponent; this is not a saved-game field. */
  aiEnabled = true;
  state: GameState;
  blocked: Uint8Array;
  waterBlocked: Uint8Array;
  private grids: Record<Owner, Uint8Array>;
  constructor(seed = 803, difficulty: Difficulty = 'standard', options: Partial<MatchOptions> = {}) {
    const settings = { ...DEFAULT_OPTIONS, ...options };
    if (settings.mode === 'campaign') { settings.scenario = settings.scenario ?? 'orleansRoad'; settings.map = 'arabia'; settings.start = 'standard'; settings.civilization = 'franks'; settings.enemyCivilization = 'britons'; seed = SCENARIOS[settings.scenario].seed; } else settings.scenario = null;
    if (settings.mode === 'deathMatch' || settings.mode === 'regicide' || settings.mode === 'suddenDeath') settings.start = 'standard';
    if (settings.mode === 'suddenDeath') settings.victory = 'conquest';
    if (settings.map === 'nomad') {
      if (settings.mode !== 'randomMap') settings.map = 'arabia';
      else { settings.start = 'standard'; if (settings.victory === 'strongholds') settings.victory = 'conquest'; }
    }
    if (settings.start === 'settlement') settings.map = 'rivers';
    const size = settings.start === 'settlement' ? 60 : 96;
    const map: ReturnType<typeof generateMap> & { bases?: Point[] } = settings.start === 'settlement' ? generateMap(seed) : generateRandomMap(seed, settings.map, size);
    const bases = map.bases ?? [{ x: 15, y: 29 }, { x: 44, y: 27 }];
    this.state = {
      version: 12, seed, size, terrain: map.terrain, nodes: map.nodes, units: [], buildings: [], rememberedBuildings: [], fog: Array<number>(size * size).fill(0),
      opponentView: { fog: Array<number>(size * size).fill(0), buildings: [] },
      players: { 1: newPlayer(settings.civilization), 2: newPlayer(settings.enemyCivilization) }, time: 0, nextId: Math.max(999, ...map.nodes.map(n => n.id)) + 1, eventId: 1,
      events: [], effects: [], projectiles: [], randomState: (seed ^ 0x9e3779b9) >>> 0, difficulty, status: 'playing', fogTimer: 0,
      ai: { nextThink: 1, nextRaid: difficulty === 'relaxed' ? 1200 : difficulty === 'veteran' ? 600 : 900, raids: 0, scout: null },
      scenario: null, options: settings, market: { food: 100, wood: 100, stone: 130 }, victoryTimers: { 1: { wonder: 0, relic: 0 }, 2: { wonder: 0, relic: 0 } },
    };
    this.blocked = new Uint8Array(size * size);
    this.waterBlocked = new Uint8Array(size * size);
    this.grids = { 1: new Uint8Array(size * size), 2: new Uint8Array(size * size) };
    for (const owner of [1, 2] as Owner[]) {
      const b = bases[owner - 1];
      if (settings.map === 'nomad') {
        this.state.players[owner].nomadOpening = { settled: false, horsePending: null };
        for (const point of nomadVillagers(b)) this.addUnit('villager', owner, point.x, point.y);
        this.state.players[owner].resources.wood += NOMAD_RESOURCES.wood;
        this.state.players[owner].resources.stone += NOMAD_RESOURCES.stone;
        continue;
      }
      this.addBuilding('townCenter', owner, b.x, b.y);
      for (let i = 0; i < 3; i++) this.addUnit('villager', owner, b.x - 1.5 + i, b.y + 3.5);
      this.addUnit(this.state.players[owner].civilization === 'aztecs' ? 'eagleScout' : 'scout', owner, b.x + 4.5, b.y + 3.5);
      if (settings.start === 'settlement') {
        this.state.players[owner].resources = { food: 500, wood: 500, gold: 200, stone: 300 };
        if (this.state.players[owner].civilization !== 'huns') {
          this.addBuilding('house', owner, b.x - 5, b.y + 3);
          this.addBuilding('house', owner, b.x + 4, b.y - 5);
        }
        this.addBuilding('barracks', owner, b.x + 5.5, b.y + 1.5);
        this.addBuilding('mill', owner, b.x - 6, b.y - 2);
        this.addBuilding('lumberCamp', owner, b.x - 4, b.y - 8);
        for (let i = 0; i < 3; i++) this.addUnit('villager', owner, b.x - 3.5, b.y - 3.5 - i);
        if (owner === 2) this.addBuilding('castle', owner, b.x + 1, b.y - 7);
      }
    }
    initializeMode(this);
    // Apply after mode-specific stockpiles, once at creation, never on load.
    for (const p of Object.values(this.state.players)) {
      if (p.civilization === 'aztecs') p.resources.gold += 50;
      if (p.civilization === 'huns') p.resources.wood = Math.max(0, p.resources.wood - 100);
    }
    this.state.nodes = this.state.nodes.filter(n => !this.state.buildings.some(b => entityDistance(n, b) < .4));
    this.rebuildGrid();
    for (const unit of this.state.units) { Object.assign(unit, this.openPoint(unit, unit.owner)); unit.anchor = { x: unit.x, y: unit.y }; }
    this.updateFog(); if (settings.mode === 'randomMap') this.notify(settings.map === 'nomad' ? 'Three villagers, no Town Center. Explore, choose a site, and build your first settlement.' : 'Build your economy, advance through four ages, and conquer your rival.', 'info');
  }
  addBuilding(kind: BuildingKind, owner: Owner, x: number, y: number, complete = true): Building {
    const hp = buildingStats(kind, this.state.players[owner]).hp;
    const b: Building = { entity: 'building', id: this.state.nextId++, kind, owner, x, y, hp: complete ? hp : 1, maxHp: hp, progress: complete ? 1 : 0, queue: [], rally: null, cooldown: 0, lastHit: -100, amount: kind === 'farm' ? farmFood(this.state.players[owner]) : kind === 'fishTrap' ? 715 : 0,
      garrison: [], relics: [], gateOpen: false, gateLocked: false, autoReseed: true, rallyTarget: null, attackTarget: null };
    this.state.buildings.push(b); return b;
  }
  addUnit(kind: UnitKind, owner: Owner, x: number, y: number): Unit {
    const hp = unitStats(kind, this.state.players[owner]).hp;
    const unit: Unit = { entity: 'unit', id: this.state.nextId++, kind, owner, x, y, hp, maxHp: hp, order: { type: 'idle' }, path: [], pathTimer: 0, cooldown: 0, work: 0, carrying: 0, carryKind: 'food', facing: 1, lastHit: -100,
      orders: [], stance: 'aggressive', formation: 'line', anchor: { x, y }, garrisonedIn: null, faith: 100, relicId: null, packed: kind === 'trebuchet', cargo: [], attackWindup: null, militaryKills: 0 };
    const charge = unitCharge(kind, this.state.players[owner]); if (charge) unit.charge = charge.maximum;
    this.state.units.push(unit); return unit;
  }
  get(id: number): Entity | undefined { return this.state.units.find(e => e.id === id) ?? this.state.buildings.find(e => e.id === id) ?? this.state.nodes.find(e => e.id === id); }
  units(owner: Owner): Unit[] { return this.state.units.filter(u => u.owner === owner && u.hp > 0); }
  buildings(owner: Owner): Building[] { return this.state.buildings.filter(b => b.owner === owner && b.hp > 0); }
  population(owner: Owner): number { return this.units(owner).reduce((n,u)=>n+(UNITS[u.kind].population ?? 1),0); }
  capacity(owner: Owner): number {
    const p = this.state.players[owner];
    if (p.civilization === 'huns') return this.state.options.populationLimit;
    const buildings = this.buildings(owner);
    return populationBonus(p) + Math.min(this.state.options.populationLimit, (p.nomadsHousing ?? 0) + buildings.reduce((n, b) => n + (b.progress === 1 ? BUILDINGS[b.kind].population ?? 0 : 0), 0));
  }
  private retainHousing(b: Building) {
    const p = this.state.players[b.owner];
    // Record at the actual loss, before a later research completion can make
    // a dead, not-yet-cleaned-up House appear eligible retroactively.
    if (b.kind !== 'house' || b.progress !== 1 || !p.techs.includes('nomads')) return;
    p.nomadsHousing = Math.min(this.state.options.populationLimit, (p.nomadsHousing ?? 0) + (BUILDINGS.house.population ?? 0));
  }
  reservedPopulation(owner: Owner): number { return this.population(owner) + this.buildings(owner).reduce((sum, b) => sum + b.queue.filter(q => q.type === 'unit').length, 0); }
  cost(type: 'unit' | 'building' | 'tech', kind: UnitKind | BuildingKind | Tech, owner: Owner = 1): Cost { return type === 'tech' && kind === 'spies' ? { gold: spiesGold(this.state, owner) } : adjustedCost(type, kind, this.state.players[owner]); }
  canAfford(cost: Cost, owner: Owner = 1): boolean { return Object.entries(cost).every(([key, value]) => this.state.players[owner].resources[key as Resource] + 1e-8 >= value); }
  pay(cost: Cost, owner: Owner): boolean { if (!this.canAfford(cost, owner)) return false; for (const [key, value] of Object.entries(cost)) this.state.players[owner].resources[key as Resource] = Math.max(0, this.state.players[owner].resources[key as Resource] - value); return true; }
  notify(text: string, type: 'info' | 'success' | 'warning' | 'battle' = 'info', point?: Point, owner: Owner = 1) { this.state.events.push({ id: this.state.eventId++, time: this.state.time, text, type, owner, ...(point ? { x: point.x, y: point.y } : {}) }); if (this.state.events.length > 60) this.state.events.shift(); }
  rebuildGrid() {
    const { size } = this.state; this.blocked.fill(0); this.waterBlocked.fill(1);
    this.state.terrain.forEach((type, index) => { if (type === 2) this.blocked[index] = 1; if (type === 2 || type === 3) this.waterBlocked[index] = 0; });
    for (const n of this.state.nodes) if (n.amount > 0 && ['tree', 'berries', 'gold', 'stone'].includes(n.kind)) this.blocked[Math.floor(n.y) * size + Math.floor(n.x)] = 1;
    this.grids[1].set(this.blocked); this.grids[2].set(this.blocked);
    for (const b of this.state.buildings) {
      if (b.hp <= 0 || b.kind === 'farm' || b.kind === 'fishTrap') continue;
      const half = BUILDINGS[b.kind].size / 2;
      for (let y = Math.floor(b.y - half); y < b.y + half; y++) for (let x = Math.floor(b.x - half); x < b.x + half; x++) if (x >= 0 && y >= 0 && x < size && y < size) {
        const i = y * size + x; this.blocked[i] = 1; this.waterBlocked[i] = 1;
        for (const owner of [1, 2] as Owner[]) this.grids[owner][i] = isGate(b.kind) && b.owner === owner && b.progress === 1 && !b.gateLocked ? 0 : 1;
      }
    }
  }
  isVisible(e: Entity, viewer: Owner = 1): boolean { return entityVisible(this.state, e, viewer); }
  isPointVisible(point: Point, viewer: Owner = 1): boolean { return pointVisible(this.state, point, viewer); }
  isSelectable(e: Entity): boolean {
    return e.entity === 'resource' ? e.amount > 0 && this.isVisible(e) : e.hp > 0 && this.isVisible(e) && !(e.entity === 'unit' && e.garrisonedIn !== null);
  }
  isExplored(p: Point, viewer: Owner = 1): boolean { return pointExplored(this.state, p, viewer); }
  canPlace(kind: BuildingKind, x: number, y: number, owner: Owner = 1): string | null {
    const def = BUILDINGS[kind], half = def.size / 2;
    const requirement = buildingRequirement(kind,owner,this.state); if (requirement) return requirement;
    if (!this.canAfford(this.cost('building', kind, owner), owner)) return 'Not enough resources.';
    let land = 0, water = 0;
    for (let gy = Math.floor(y - half); gy < y + half; gy++) for (let gx = Math.floor(x - half); gx < x + half; gx++) {
      if (gx < 1 || gy < 1 || gx >= this.state.size - 1 || gy >= this.state.size - 1) return 'Build inside the map.';
      const tile = gy * this.state.size + gx, wet = terrainAt(this.state, gx, gy) === 2;
      if (wet) water++; else land++;
      if (def.placement === 'shore' ? (!wet && this.blocked[tile] || terrainAt(this.state,gx,gy) === 3) : def.placement === 'water' ? !wet || this.waterBlocked[tile] : this.blocked[tile] || terrainAt(this.state,gx,gy) === 3) return 'This site is obstructed.';
      if (this.state.nodes.some(n => n.amount > 0 && Math.floor(n.x) === gx && Math.floor(n.y) === gy && !['sheep','boar','deer'].includes(n.kind))) return 'This site is obstructed.';
      if (!this.isExplored({ x: gx, y: gy }, owner)) return 'Explore this area first.';
    }
    if (def.placement === 'shore' && (!land || !water)) return 'Place a dock across a shoreline.';
    if (this.state.buildings.some(b => b.hp > 0 && Math.abs(b.x - x) < (BUILDINGS[b.kind].size + def.size) / 2 && Math.abs(b.y - y) < (BUILDINGS[b.kind].size + def.size) / 2)) return 'This site is occupied.';
    if (this.state.units.some(u => u.hp > 0 && !u.garrisonedIn && Math.abs(u.x - x) < half && Math.abs(u.y - y) < half)) return 'Move units away from the building site.';
    return null;
  }
  place(kind: BuildingKind, x: number, y: number, builders: number[], owner: Owner = 1, queued = false): Building | string {
    if (this.state.status !== 'playing') return 'The battle has ended.';
    const workers = builders.map(id => this.get(id)).filter((u): u is Unit => u?.entity === 'unit' && u.owner === owner && u.kind === (BUILDINGS[kind].builder ?? 'villager') && u.hp > 0 && !u.garrisonedIn);
    if (!workers.length) return 'Select a ' + UNITS[BUILDINGS[kind].builder ?? 'villager'].name.toLowerCase() + ' to build.';
    const error = this.canPlace(kind, x, y, owner); if (error) return error;
    const paidCost = this.cost('building', kind, owner);
    this.pay(paidCost, owner); const b = this.addBuilding(kind, owner, x, y, false); b.paidCost = paidCost; this.rebuildGrid();
    workers.forEach(u => this.setOrder(u, { type: 'build', target: b.id }, queued));
    this.notify(BUILDINGS[kind].name + ' foundation placed.', 'info', b, owner);
    return b;
  }
  placeWall(kind: 'wall' | 'palisade', from: Point, to: Point, builders: number[], queued = false, owner: Owner = 1): string | null {
    const dx = Math.floor(to.x) - Math.floor(from.x), dy = Math.floor(to.y) - Math.floor(from.y), steps = Math.max(Math.abs(dx), Math.abs(dy));
    let count = 0, error = '';
    for (let i = 0; i <= Math.min(steps, 100); i++) {
      const x = Math.floor(from.x) + Math.round(dx * i / Math.max(1, steps)) + .5, y = Math.floor(from.y) + Math.round(dy * i / Math.max(1, steps)) + .5;
      const result = this.place(kind, x, y, builders, owner, queued || count > 0);
      if (typeof result === 'string') { error = result; continue; } count++;
    }
    return count ? (error ? count + ' wall sections placed. ' + error : null) : error;
  }
  train(buildingId: number, requested: UnitKind): string | null {
    const b = this.get(buildingId); if (this.state.status !== 'playing') return 'The battle has ended.';
    if (b?.entity !== 'building' || b.hp <= 0 || b.progress < 1) return 'Finish construction first.';
    const p = this.state.players[b.owner], kind = resolvedUnit(requested, p), def = UNITS[kind];
    const error = unitRequirement(kind, p, b.kind); if (error) return error;
    if (b.queue.length >= 15) return 'Production queue is full.';
    // Housing pauses production progress, not purchases into the queue.
    const paidCost = this.cost('unit', kind, b.owner);
    if (!this.pay(paidCost, b.owner)) return 'Not enough resources.';
    const rate = productionRate(b.kind, p, 'unit', kind);
    b.queue.push({ kind, type: 'unit', elapsed: 0, duration: def.trainTime / rate, paidCost }); return null;
  }
  research(buildingId: number, tech: Tech): string | null {
    const b = this.get(buildingId), def = TECHS[tech];
    if (this.state.status !== 'playing') return 'The battle has ended.';
    if (b?.entity !== 'building' || b.hp <= 0 || b.progress < 1 || b.kind !== def.building) return 'Select the correct research building.';
    const error = techRequirement(tech, b.owner, this.state); if (error) return error;
    if (b.queue.length >= 15) return 'Production queue is full.';
    const paidCost = this.cost('tech', tech, b.owner);
    if (!this.pay(paidCost, b.owner)) return 'Not enough resources.';
    b.queue.push({ type: 'tech', kind: tech, elapsed: 0, duration: researchTime(tech, this.state.players[b.owner]), paidCost }); this.state.players[b.owner].research.push(tech); return null;
  }
  completeResearch(owner: Owner, tech: Tech, paid = false) {
    const p = this.state.players[owner], newlyCompleted = !p.techs.includes(tech);
    const queuedRates = new Map(this.buildings(owner).flatMap(b => b.queue.map(q => [q, productionRate(b.kind, p, q.type, q.type === 'unit' ? q.kind as UnitKind : undefined)] as const)));
    if (newlyCompleted) p.techs.push(tech);
    if (paid && newlyCompleted && p.civilization === 'spanish' && !['feudal', 'castleAge', 'imperialAge'].includes(tech)) p.resources.gold += 20;
    p.research = p.research.filter(t => t !== tech);
    // A legacy queued Fast Fire Ship upgrade adopts the shared DE upgrade line.
    if (tech === 'fastFireShip') for (const t of ['warGalley', 'galleon'] as Tech[]) if (!p.techs.includes(t)) p.techs.push(t);
    if (tech === 'feudal') p.age = 2; if (tech === 'castleAge') p.age = 3; if (tech === 'imperialAge') p.age = 4;
    grantFreeTechnologies(p);
    for (const u of this.units(owner)) { u.kind = upgradedUnit(u.kind, p); refreshStats(u, p); }
    for (const b of this.buildings(owner)) {
      refreshStats(b, p);
      // Work-rate research also accelerates work already bought. Preserve the
      // completed fraction, the paid price and the original unit training time.
      for (const q of b.queue) {
        const ratio = queuedRates.get(q)! / productionRate(b.kind, p, q.type, q.type === 'unit' ? q.kind as UnitKind : undefined);
        q.duration *= ratio; q.elapsed *= ratio;
      }
    }
    if (tech === 'spies') this.updateFog();
    this.notify(TECHS[tech].name + ' completed.', 'success', undefined, owner);
  }
  cancelProduction(buildingId: number, index: number, owner: Owner = 1): boolean {
    const b = this.get(buildingId); if (b?.entity !== 'building' || b.owner !== owner || !b.queue[index]) return false;
    const [job] = b.queue.splice(index, 1), cost = job.paidCost ?? this.cost(job.type, job.kind, b.owner);
    for (const [key, amount] of Object.entries(cost)) this.state.players[b.owner].resources[key as Resource] += amount;
    if (job.type === 'tech') this.state.players[b.owner].research = this.state.players[b.owner].research.filter(t => t !== job.kind);
    return true;
  }
  setOrder(unit: Unit, order: Order, queued = false) {
    // An explicit command takes control away from a Town Bell recall.
    delete unit.shelter;
    if (queued && unit.order.type !== 'idle') { if (unit.orders.length < 100) unit.orders.push(structuredClone(this.observeOrder(unit, order))); return; }
    if (!queued) unit.orders = [];
    this.transition(unit, order); unit.anchor = { x: unit.x, y: unit.y };
  }
  private observeOrder(unit: Unit, order: Order): Order {
    if ((order.type === 'attack' || order.type === 'convert' || order.type === 'gather' || order.type === 'relic') && !order.lastSeen) {
      const target = this.get(order.target);
      if (target && this.isVisible(target, unit.owner) && (order.type === 'attack' || order.type === 'convert' || target.entity === 'resource')) return { ...order, lastSeen: { x: target.x, y: target.y } };
    }
    return order;
  }
  private transition(unit: Unit, order: Order) { unit.order = structuredClone(this.observeOrder(unit, order)); unit.path = []; unit.pathTimer = 0; unit.work = 0; unit.attackWindup = null; delete unit.autoCombat; }
  private finish(unit: Unit) { this.transition(unit, unit.orders.shift() ?? { type: 'idle' }); unit.anchor = { x: unit.x, y: unit.y }; }
  setStance(ids: number[], stance: Stance, owner: Owner = 1) { for (const id of ids) { const u = this.get(id); if (u?.entity === 'unit' && u.owner === owner) { u.stance = stance; u.anchor = { x: u.x, y: u.y }; if (stance === 'noAttack') u.attackWindup = null; } } }
  setFormation(ids: number[], formation: Formation, owner: Owner = 1) { for (const id of ids) { const u = this.get(id); if (u?.entity === 'unit' && u.owner === owner) u.formation = formation; } }
  command(ids: number[], point: Point, targetId?: number, attackMove = false, queued = false, mode?: 'garrison' | 'patrol' | 'guard' | 'follow' | 'unload' | 'attackGround', owner: Owner = 1) {
    const candidate = targetId ? this.get(targetId) : undefined, target = candidate && this.isVisible(candidate, owner) ? candidate : undefined;
    const units = ids.map(id => this.get(id)).filter((e): e is Unit => e?.entity === 'unit' && e.owner === owner && e.hp > 0 && !e.garrisonedIn);
    for (const [i, u] of units.entries()) {
      let order: Order;
      if (mode === 'attackGround') { if (UNITS[u.kind].attackGround) this.setOrder(u,{ type: 'attackGround', ...point },queued); continue; }
      if (mode === 'unload' || !mode && u.kind === 'siegeTower' && u.cargo.length && target?.entity === 'building' && isTowerWall(target) || u.kind === 'transportShip' && u.cargo.length && terrainAt(this.state, point.x, point.y) !== 2 && !(target?.entity === 'unit' && target.owner === u.owner)) {
        this.unloadAt(u, target?.entity === 'building' && isTowerWall(target) ? target : point, queued); continue;
      }
      const route = target?.entity === 'building' ? this.tradeRoute(u, target) : null;
      if (route) order = route;
      else if (!mode && u.kind === 'villager' && target?.entity === 'unit' && target.owner === owner && isMechanical(target.kind) && target.hp < target.maxHp) order = { type: 'repair', target: target.id };
      else if ((!mode || mode === 'garrison') && target?.entity === 'unit' && canBoard(u,target)) order = { type: 'board', target: target.id };
      else if (mode === 'patrol') order = { type: 'patrol', ...point, origin: { x: u.x, y: u.y }, returning: false };
      else if (mode && target && target.entity !== 'resource' && target.owner === owner) order = { type: mode, target: target.id };
      else if (target && isAlive(target) && this.isVisible(target, owner) && target.entity !== 'resource' && target.owner !== owner) order = { type: isMonk(u.kind) ? 'convert' : 'attack', target: target.id, lastSeen: { x: target.x, y: target.y } };
      else if (isMonk(u.kind) && target?.entity === 'resource' && target.kind === 'relic' && target.amount > 0) order = { type: 'relic', target: target.id };
      else if (isMonk(u.kind) && target?.entity === 'unit' && target.owner === owner) order = { type: 'heal', target: target.id };
      else if (isMonk(u.kind) && u.relicId && target?.entity === 'building' && target.kind === 'monastery' && target.owner === owner) order = { type: 'relic', target: target.id };
      else if (target?.entity === 'building' && u.kind === (BUILDINGS[target.kind].builder ?? 'villager') && target.owner === owner && target.progress < 1) order = { type: 'build', target: target.id };
      else if (target && canGather(u, target) && (target.entity === 'building' && target.autoReseed || isGatherable(target)) && (target.entity === 'resource' || target.owner === owner)) order = { type: 'gather', target: target.id };
      else if (u.kind === 'villager' && target?.entity === 'building' && target.owner === owner && target.hp < target.maxHp) order = { type: 'repair', target: target.id };
      else if (u.carrying > 0 && target?.entity === 'building' && isDropoff(u, target)) order = { type: 'return', target: target.id, resume: 0 };
      else {
        const width = u.formation === 'line' ? Math.ceil(Math.sqrt(units.length) * 1.5) : Math.ceil(Math.sqrt(units.length)), spacing = u.formation === 'spread' ? 2 : .8;
        const x = (i % width - (width - 1) / 2) * spacing + (u.formation === 'flank' ? (i % 2 ? 3 : -3) : 0), y = (Math.floor(i / width) - Math.floor(units.length / width) / 2) * spacing;
        order = { type: attackMove ? 'attackMove' : 'move', ...this.openPoint({ x: point.x + (units.length > 1 ? x : 0), y: point.y + (units.length > 1 ? y : 0) }, u.owner, isShip(u.kind) ? 'water' : 'land') };
      }
      this.setOrder(u, order, queued);
    }
    for (const id of ids) {
      const e = this.get(id);
      if (e?.entity === 'building' && e.owner === owner) {
        if (target && target.entity !== 'resource' && target.owner !== e.owner && this.isVisible(target, owner) && buildingStats(e.kind,this.state.players[e.owner]).attack) e.attackTarget = target.id;
        else { e.attackTarget = null; e.rally = { x: point.x, y: point.y }; e.rallyTarget = target?.id ?? null; }
      }
      if (e?.entity === 'resource' && e.kind === 'sheep' && e.owner === owner && e.hp! > 0 && e.amount > 0) commandHerd(e, this.openPoint(point, owner), queued);
    }
  }
  openPoint(point: Point, owner?: Owner, domain: 'land' | 'water' = 'land'): Point {
    const { size } = this.state, grid = domain === 'water' ? this.waterBlocked : owner ? this.grids[owner] : this.blocked;
    const x = Math.max(1, Math.min(size - 2, Math.floor(point.x))), y = Math.max(1, Math.min(size - 2, Math.floor(point.y)));
    for (let r = 0; r < size; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && !grid[ny * size + nx]) return { x: nx + .5, y: ny + .5 };
    }
    return { x: x + .5, y: y + .5 };
  }
  gridFor(u: Pick<Unit, 'kind' | 'owner'>): Uint8Array { return isShip(u.kind) ? this.waterBlocked : this.grids[u.owner]; }
  canReach(u: Pick<Unit, 'kind' | 'owner' | 'x' | 'y'>, point: Point, range = .65, footprint = 0): boolean {
    const center = { x: Math.floor(u.x) + .5, y: Math.floor(u.y) + .5 };
    if (Math.hypot(Math.max(0,Math.abs(center.x-point.x)-footprint),Math.max(0,Math.abs(center.y-point.y)-footprint)) <= range) return true;
    return findPath(this.state.size,this.gridFor(u),u,point,range,footprint).length > 0;
  }
  spawnPoint(b: Pick<Building, 'kind' | 'owner' | 'x' | 'y' | 'rally'>, kind: UnitKind): Point | null {
    const grid = this.gridFor({kind,owner:b.owner}), half = BUILDINGS[b.kind].size/2, candidates: Point[] = [];
    for (let y = Math.floor(b.y-half)-1; y <= b.y+half; y++) for (let x = Math.floor(b.x-half)-1; x <= b.x+half; x++) {
      if (x < 1 || y < 1 || x >= this.state.size-1 || y >= this.state.size-1 || grid[y*this.state.size+x]) continue;
      if (this.state.units.some(u => u.hp > 0 && !u.garrisonedIn && Math.hypot(u.x-x-.5,u.y-y-.5)<.4)) continue;
      candidates.push({x:x+.5,y:y+.5});
    }
    return candidates.sort((a,bp) => distance(a,b.rally ?? {x:b.x,y:b.y+half+1})-distance(bp,b.rally ?? {x:b.x,y:b.y+half+1}))[0] ?? null;
  }
  landingPoint(ship: Unit, destination: Point): { water: Point; land: Point } | null {
    const size = this.state.size, landGrid = this.grids[ship.owner], coast: {water:Point;land:Point}[] = [];
    const goal = this.openPoint(destination,ship.owner);
    for (let y = 1; y < size-1; y++) for (let x = 1; x < size-1; x++) if (!this.waterBlocked[y*size+x]) {
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) if (!landGrid[(y+dy)*size+x+dx] && this.state.terrain[(y+dy)*size+x+dx] !== 3) {
        coast.push({water:{x:x+.5,y:y+.5},land:{x:x+dx+.5,y:y+dy+.5}});
      }
    }
    coast.sort((a,b) => distance(a.land,goal)-distance(b.land,goal) || distance(a.water,ship)-distance(b.water,ship));
    return coast.find(c => this.canReach({kind:'villager',owner:ship.owner,...c.land},goal,1) && this.canReach(ship,c.water)) ?? null;
  }
  unloadAt(ship: Unit, destination: Point, queued = false): boolean {
    if (!ship.cargo.length) return false;
    if (ship.kind === 'siegeTower') {
      const wall = this.state.buildings.find(b => Math.floor(b.x) === Math.floor(destination.x) && Math.floor(b.y) === Math.floor(destination.y) && isTowerWall(b) && this.isVisible(b,ship.owner));
      if (wall) {
        const landing = towerCrossings(wall,this.state.size,this.gridFor(ship)).sort((a,b) => distance(ship,a)-distance(ship,b)).find(o => this.canReach(ship,o,.15));
        if (!landing) { this.notify('No clear landing across that wall.', 'warning', undefined, ship.owner); return false; }
        this.setOrder(ship,landing,queued); return true;
      }
    }
    if (isLandCarrier(ship.kind)) { const land = this.openPoint(destination,ship.owner); if (!this.canReach(ship,land)) return false; this.setOrder(ship,{type:'unload',...land,land},queued); return true; }
    if (ship.kind !== 'transportShip') return false;
    const landing = this.landingPoint(ship,destination);
    if (!landing) { this.notify('No reachable landing on that shore.', 'warning', undefined, ship.owner); return false; }
    this.setOrder(ship,{type:'unload',...landing.water,land:landing.land},queued); return true;
  }
  unloadUnit(id: number, unitId: number, destination: Point, queued = false, owner: Owner = 1): string | null {
    const ship = this.get(id), unit = this.get(unitId);
    if (ship?.entity !== 'unit' || ship.kind !== 'transportShip' || ship.owner !== owner || ship.hp <= 0 || ship.garrisonedIn) return 'Select your Transport Ship.';
    if (unit?.entity !== 'unit' || unit.owner !== owner || unit.hp <= 0 || unit.garrisonedIn !== ship.id || !ship.cargo.includes(unit.id)) return 'That unit is no longer aboard this ship.';
    const landing = this.landingPoint(ship, destination);
    if (!landing) return 'No reachable landing on that shore.';
    this.setOrder(ship, {type:'unload', ...landing.water, land:landing.land, unitId}, queued); return null;
  }
  private updateUnload(ship: Unit, order: Extract<Order,{type:'unload'}>, dt: number) {
    if (order.unitId !== undefined) {
      const unit = this.get(order.unitId);
      if (ship.kind !== 'transportShip' || unit?.entity !== 'unit' || unit.hp <= 0 || unit.owner !== ship.owner || unit.garrisonedIn !== ship.id || !ship.cargo.includes(unit.id)) { this.finish(ship); return; }
    }
    if (ship.kind === 'siegeTower') {
      if (!ship.cargo.length || !validTowerUnload(order)) { this.finish(ship); return; }
      if (!this.move(ship,order,dt,.15)) return;
      if (order.x === order.land.x && order.y === order.land.y) { this.releaseLandCarrier(ship); this.finish(ship); return; }
      const wall = this.state.buildings.find(b => b.x === (order.x+order.land.x)/2 && b.y === (order.y+order.land.y)/2 && isTowerWall(b));
      if (!wall || !this.isVisible(wall,ship.owner)) { this.finish(ship); return; }
      // Recheck after every passenger: construction or a second wall may have blocked the far tile.
      if (!towerCrossings(wall,this.state.size,this.gridFor(ship)).some(o => o.x === order.x && o.y === order.y && o.land.x === order.land.x && o.land.y === order.land.y)) return;
      ship.facing = (order.land.x-ship.x)-(order.land.y-ship.y) >= 0 ? 1 : -1;
      ship.work += dt; if (ship.work + 1e-8 < .5) return; ship.work = 0;
      const u = this.get(ship.cargo.shift()!);
      if (u?.entity === 'unit' && u.hp > 0) { u.garrisonedIn = null; Object.assign(u,order.land); this.finish(u); }
      if (!ship.cargo.length) this.finish(ship);
      return;
    }
    if (isRam(ship.kind)) { if (this.move(ship,order,dt,.55)) { this.releaseLandCarrier(ship); this.finish(ship); } return; }
    if (ship.kind !== 'transportShip' || !ship.cargo.length) { this.finish(ship); return; }
    if (!this.move(ship,order,dt,.15)) return;
    const tile = Math.floor(order.land.y)*this.state.size+Math.floor(order.land.x);
    if (this.grids[ship.owner][tile] || distance(ship,order.land)>1.6) return;
    ship.work += dt; if (ship.work < .5) return; ship.work = 0;
    // A single real shoreline tile is used for each passenger; normal separation
    // handles disembarked units without ever placing them on water.
    const index = order.unitId === undefined ? 0 : ship.cargo.indexOf(order.unitId);
    const u = this.get(ship.cargo.splice(index, 1)[0]);
    if (u?.entity === 'unit' && u.hp > 0) { u.garrisonedIn = null; Object.assign(u,order.land); this.finish(u); }
    if (order.unitId !== undefined || !ship.cargo.length) this.finish(ship);
  }
  private releaseLandCarrier(ram: Unit, unitId?: number): number {
    // Land-carrier passengers emerge on its walkable tile; normal separation spreads them.
    const point = this.openPoint(ram,ram.owner);
    if (distance(point,ram) > 1.6) return 0;
    const remaining: number[] = []; let released = 0;
    for (const id of ram.cargo) {
      if (unitId !== undefined && id !== unitId) { remaining.push(id); continue; }
      const u = this.get(id); if (u?.entity === 'unit' && u.hp > 0 && u.garrisonedIn === ram.id) { u.garrisonedIn = null; Object.assign(u,point); this.finish(u); released++; }
    }
    ram.cargo = remaining; return released;
  }
  private tradeHome(u: Unit, kind: 'market' | 'dock'): Building | undefined {
    return this.buildings(u.owner).filter(b => b.kind === kind && b.progress === 1).sort((a,b) => distance(u,a)-distance(u,b) || a.id-b.id).find(b => this.canReach(u,b,.9,BUILDINGS[b.kind].size/2));
  }
  tradeRoute(u: Unit, partner: Building): Extract<Order,{type:'trade'}> | null {
    const kind = u.kind === 'tradeCog' ? 'dock' : u.kind === 'tradeCart' ? 'market' : null;
    if (!kind || partner.kind !== kind || partner.owner === u.owner || partner.progress < 1 || partner.hp <= 0) return null;
    const home = this.tradeHome(u, kind);
    return home ? { type:'trade',home:home.id,partner:partner.id,returning:false,loaded:0 } : null;
  }
  private updateTrade(u: Unit, order: Extract<Order,{type:'trade'}>, dt: number) {
    const kind = u.kind === 'tradeCog' ? 'dock' : u.kind === 'tradeCart' ? 'market' : null;
    if (!kind) { this.finish(u); return; }
    const original = this.get(order.home), other = this.get(order.partner);
    const home = original?.entity === 'building' && original.kind === kind && original.owner === u.owner && original.hp > 0 && original.progress === 1 ? original : this.tradeHome(u, kind);
    // Losing the last usable home abandons the cargo. Otherwise retain the
    // loaded amount and redirect to the nearest reachable completed producer.
    if (!home) { this.finish(u); return; }
    if (home.id !== order.home) { order.home = home.id; u.path = []; u.pathTimer = 0; }
    const partner = other?.entity === 'building' && other.kind === kind && other.owner !== u.owner && other.hp > 0 && other.progress === 1 ? other : null;
    // A lost partner ends this route after the home leg, including empty carts
    // that had not yet collected gold. Never silently choose a new partner.
    if (!partner && !order.returning) { order.returning = true; u.path = []; u.pathTimer = 0; }
    const destination = order.returning ? home : partner;
    if (!destination || !this.move(u,destination,dt,.9,BUILDINGS[destination.kind].size/2)) return;
    if (order.returning) {
      this.state.players[u.owner].resources.gold += order.loaded; this.state.players[u.owner].gathered.gold += order.loaded; order.loaded = 0;
      if (!partner || u.orders.length) { this.finish(u); return; }
    }
    // The payout formula remains provisional pending native-DE calibration
    // (tracked in docs/PARITY.md); route recovery does not change its amount.
    else if (partner) order.loaded = Math.max(1,Math.round(distance(home,partner) ** 2 * .01 * (this.state.players[u.owner].civilization === 'spanish' ? 1.25 : 1)));
    order.returning = !order.returning; u.path = []; u.pathTimer = 0;
  }
  marketPrice(resource: 'food' | 'wood' | 'stone', buy: boolean, owner: Owner = 1): number { const fee = this.state.players[owner].techs.includes('guilds') ? .15 : .3; return buy ? Math.ceil(this.state.market[resource] * (1 + fee)) : Math.floor(this.state.market[resource] * (1 - fee)); }
  treasonRequirement(buildingId: number, owner: Owner = 1): string | null {
    if (this.state.status !== 'playing') return 'The battle has ended.';
    if (this.state.options.mode !== 'regicide') return 'Treason is available in Regicide.';
    const b=this.get(buildingId);
    if (b?.entity !== 'building' || b.kind !== 'castle' || b.owner !== owner || b.hp <= 0 || b.progress !== 1) return 'Select your completed Castle.';
    return this.canAfford({gold:TREASON_GOLD},owner) ? null : 'Need 400 gold.';
  }
  treason(buildingId: number, owner: Owner = 1): string | null {
    const error=this.treasonRequirement(buildingId,owner);if(error)return error;
    this.pay({gold:TREASON_GOLD},owner);this.state.players[owner].treasonUntil=this.state.time+TREASON_SECONDS;
    this.notify('Enemy Kings are marked on the minimap for '+TREASON_SECONDS+' seconds.','success',undefined,owner);return null;
  }
  tributeCost(amount: number, owner: Owner = 1): number { return amount + Math.round(amount * tributeRate(this.state.players[owner])); }
  tributeRequirement(resource: Resource, amount: number, owner: Owner = 1): string | null {
    if (![1,2].includes(owner) || !['food','wood','gold','stone'].includes(resource) || ![100,500].includes(amount)) return 'Invalid tribute.';
    if (this.state.status !== 'playing' || this.state.players[1].resigned || this.state.players[2].resigned) return 'The battle has ended.';
    if (!this.buildings(owner).some(b => b.kind === 'market' && b.progress === 1)) return 'Build a market first.';
    return this.canAfford({[resource]:this.tributeCost(amount,owner)},owner) ? null : 'Not enough resources for the tribute and fee.';
  }
  tribute(resource: Resource, amount: number, owner: Owner = 1): string | null {
    const error=this.tributeRequirement(resource,amount,owner);if(error)return error;
    const cost=this.tributeCost(amount,owner),recipient:Owner=owner===1?2:1;
    this.pay({[resource]:cost},owner);this.state.players[recipient].resources[resource]+=amount;
    this.notify(`Sent ${amount} ${resource} in tribute (${cost-amount} fee).`,'success',undefined,owner);
    this.notify(`Your opponent sent you ${amount} ${resource}.`,'success',undefined,recipient);
    return null;
  }
  trade(resource: 'food' | 'wood' | 'stone', buy: boolean, owner: Owner = 1): string | null {
    if (!this.buildings(owner).some(b => b.kind === 'market' && b.progress === 1)) return 'Build a market first.';
    const price = this.marketPrice(resource, buy, owner), cost = buy ? { gold: price } : { [resource]: 100 };
    if (!this.pay(cost, owner)) return 'Not enough resources.';
    this.state.players[owner].resources[buy ? resource : 'gold'] += buy ? 100 : price;
    this.state.market[resource] = Math.max(20, Math.min(999, this.state.market[resource] + (buy ? 3 : -3))); return null;
  }
  townBell(id: number, owner: Owner = 1, workerIds?: ReadonlySet<number>): string | null {
    const bell = this.get(id);
    if (this.state.status !== 'playing') return 'The battle has ended.';
    if (bell?.entity !== 'building' || bell.kind !== 'townCenter' || bell.owner !== owner || bell.hp <= 0 || bell.progress !== 1) return 'Select your completed Town Center.';
    bell.bellRinging = !bell.bellRinging;
    if (!bell.bellRinging) {
      for (const u of this.units(owner)) if (u.shelter?.bell === id) { u.shelter.returning = true; this.updateShelter(u); }
      this.notify('Town Bell stopped. Recalled villagers are returning to work.', 'info', bell, owner); return null;
    }
    // A second recall can keep workers whose requested exit is still blocked.
    for (const u of this.units(owner)) if (u.shelter?.bell === id) u.shelter.returning = false;
    const recalled = this.recallVillagers(id, owner, workerIds);
    this.notify(recalled ? `Town Bell: ${recalled} villagers seeking shelter.` : 'Town Bell: no free shelter for nearby villagers.', 'warning', bell, owner);
    return null;
  }
  /** Shared admission and work bookmarks; AI may recall only endangered workers. */
  recallVillagers(id: number, owner: Owner, workerIds?: ReadonlySet<number>): number {
    const bell = this.get(id);
    if (this.state.status !== 'playing' || bell?.entity !== 'building' || bell.kind !== 'townCenter' || bell.owner !== owner || bell.hp <= 0 || bell.progress !== 1 || !bell.bellRinging) return 0;
    const shelters = this.buildings(owner).filter(b => b.progress === 1 && ['townCenter', 'castle', 'tower', 'bombardTower'].includes(b.kind) && distance(b, bell) <= 25);
    const vacancies = new Map(shelters.map(b => [b.id, garrisonCapacity(b.kind, this.state.players[owner]) - b.garrison.length - this.units(owner).filter(u => !u.garrisonedIn && u.shelter?.target === b.id && !u.shelter.returning).length]));
    const workers = this.units(owner).filter(u => u.kind === 'villager' && !u.garrisonedIn && !u.shelter && u.order.type !== 'garrison' && (!workerIds || workerIds.has(u.id)) && distance(u, bell) <= 25);
    const pairs = workers.flatMap(u => shelters.filter(b => (vacancies.get(b.id) ?? 0) > 0 && distance(u, b) <= 25 && this.canReach(u, b, .9, BUILDINGS[b.kind].size / 2)).map(b => ({ u, b, distance: distance(u, b) })));
    pairs.sort((a, b) => a.distance - b.distance || a.u.id - b.u.id || a.b.id - b.b.id);
    let recalled = 0;
    for (const { u, b } of pairs) {
      const free = vacancies.get(b.id) ?? 0; if (u.shelter || free <= 0) continue;
      const bookmark = { bell: id, target: b.id, order: structuredClone(u.order), orders: structuredClone(u.orders), anchor: { ...u.anchor }, returning: false };
      this.setOrder(u, { type: 'garrison', target: b.id }); u.shelter = bookmark;
      vacancies.set(b.id, free - 1); recalled++;
    }
    return recalled;
  }
  private restoreWork(u: Unit) {
    const bookmark = u.shelter; if (!bookmark) return;
    delete u.shelter; this.transition(u, bookmark.order); u.orders = structuredClone(bookmark.orders); u.anchor = { ...bookmark.anchor };
  }
  private updateShelter(u: Unit) {
    const bookmark = u.shelter; if (!bookmark) return;
    const bell = this.get(bookmark.bell), target = this.get(bookmark.target);
    if (bell?.entity !== 'building' || bell.kind !== 'townCenter' || bell.owner !== u.owner || bell.hp <= 0) {
      // Losing the bell cancels pending recalls; already sheltered workers stay safe.
      delete u.shelter; if (!u.garrisonedIn) this.finish(u); return;
    }
    if (!bell.bellRinging) bookmark.returning = true;
    if (!u.garrisonedIn && (target?.entity !== 'building' || target.owner !== u.owner || target.hp <= 0 || target.progress < 1 || target.garrison.length >= garrisonCapacity(target.kind, this.state.players[u.owner]))) bookmark.returning = true;
    if (!bookmark.returning) return;
    if (u.garrisonedIn) this.ungarrison(u.garrisonedIn, false, u.id); else this.restoreWork(u);
  }
  private followRally(u: Unit, b: Building) {
    if (!b.rally || b.rallyTarget === b.id) { this.setOrder(u, { type: 'idle' }); return; }
    const target = b.rallyTarget ? this.get(b.rallyTarget) : undefined;
    const route = target?.entity === 'building' ? this.tradeRoute(u, target) : null;
    if (route) this.setOrder(u, route);
    else if (target && this.isVisible(target, u.owner) && canGather(u, target) && isGatherable(target)) this.setOrder(u, { type: 'gather', target: target.id });
    else if (target?.entity === 'building' && target.owner === u.owner && target.hp > 0 && target.progress === 1 && canGarrisonKind(u.kind, target.kind)) this.setOrder(u, { type: 'garrison', target: target.id });
    else this.setOrder(u, { type: 'move', ...this.openPoint(b.rally, u.owner, isShip(u.kind) ? 'water' : 'land') });
  }
  ungarrison(id: number, forced = false, unitId?: number): number {
    const b = this.get(id); if (b?.entity === 'unit' && isLandCarrier(b.kind)) return this.releaseLandCarrier(b, unitId); if (b?.entity !== 'building') return 0;
    const remaining: number[] = []; let released = 0;
    for (const uid of b.garrison) {
      if (unitId !== undefined && uid !== unitId) { remaining.push(uid); continue; }
      const u = this.get(uid); if (u?.entity !== 'unit' || u.hp <= 0 || u.garrisonedIn !== b.id) continue;
      // Normal unloading uses distinct free perimeter tiles in the unit's domain.
      // Destruction/conversion retains the existing emergency evacuation policy.
      const point = this.spawnPoint(b, u.kind) ?? (forced ? this.openPoint({ x: b.x, y: b.y + BUILDINGS[b.kind].size / 2 + 1 }, u.owner, isShip(u.kind) ? 'water' : 'land') : null);
      if (!point) { remaining.push(uid); continue; }
      u.garrisonedIn = null; Object.assign(u, point); released++;
      if (forced) this.setOrder(u, { type: 'idle' }); else if (u.shelter?.returning) this.restoreWork(u); else this.followRally(u, b);
    }
    b.garrison = remaining; return released;
  }
  toggleGate(id: number, owner: Owner = 1) { const b = this.get(id); if (b?.entity === 'building' && b.owner === owner && isGate(b.kind)) { b.gateLocked = !b.gateLocked; this.rebuildGrid(); } }
  resign(owner: Owner = 1) { this.state.players[owner].resigned = true; this.checkVictory(0); }
  deleteEntity(id: number, owner: Owner = 1) {
    const e = this.get(id); if (!e || e.entity === 'resource' || e.owner !== owner || e.hp <= 0) return;
    if (e.entity === 'building' && e.hp > 0 && e.progress < 1) for (const [r, amount] of Object.entries(e.paidCost ?? this.cost('building', e.kind, owner))) this.state.players[owner].resources[r as Resource] += amount * (1 - e.progress);
    if (e.entity === 'building') this.retainHousing(e);
    e.hp = 0;
    if (e.entity === 'unit') this.sinkingBlast(e);
  }
  tick(dt: number) {
    if (this.state.status !== 'playing' || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, .1); this.state.time += dt;
    for (const effect of this.state.effects) effect.life -= dt;
    this.state.effects = this.state.effects.filter(e => e.life > 0);
    this.updateProjectiles(dt);
    for (const b of this.state.buildings) if (b.hp > 0 && b.progress === 1) this.updateBuilding(b, dt);
    for (const u of this.state.units) if (u.hp > 0) this.updateUnit(u, dt);
    this.updateCastleHealing(dt); this.updateAnimals(dt); this.separateUnits(); this.cleanup(); updateNomadBonus(this);
    this.state.fogTimer -= dt;
    if (this.state.fogTimer <= 0) { this.updateFog(); this.state.fogTimer = .35; }
    else { rememberBuildings(this.state); rememberBuildings(this.state, 2); }
    if (this.aiEnabled && this.state.options.mode !== 'campaign' && this.state.time >= this.state.ai.nextThink) { updateAI(this); this.state.ai.nextThink = this.state.time + 3; }
    if (this.state.scenario) updateScenario(this);
    this.checkVictory(dt);
  }
  private move(u: Unit, target: Point, dt: number, range = .55, footprint = 0, speedMultiplier = 1): boolean {
    u.attackWindup = null;
    const d = Math.hypot(Math.max(0, Math.abs(u.x - target.x) - footprint), Math.max(0, Math.abs(u.y - target.y) - footprint));
    if (d <= range) { u.path = []; return true; }
    if (u.kind === 'trebuchet' && !u.packed) { u.work += dt; if (u.work < trebuchetSetupTime(this.state.players[u.owner])) return false; u.packed = true; u.work = 0; }
    u.pathTimer -= dt;
    const grid = this.gridFor(u);
    if (u.pathTimer <= 0) {
      u.path = findPath(this.state.size, grid, u, target, range, footprint);
      // A* uses tile centers. A unit partway through its last tile must still
      // finish that step when its center satisfies the interaction radius.
      if (!u.path.length) {
        const center = { x: Math.floor(u.x) + .5, y: Math.floor(u.y) + .5 };
        const remaining = Math.hypot(Math.max(0, Math.abs(center.x-target.x)-footprint), Math.max(0, Math.abs(center.y-target.y)-footprint));
        if (remaining <= range && distance(u, center) > .01 && !grid[Math.floor(center.y)*this.state.size+Math.floor(center.x)]) u.path = [center];
      }
      u.pathTimer = u.path.length ? 2 : 3;
    }
    let remaining = unitStats(u.kind, this.state.players[u.owner], u).speed * speedMultiplier * dt;
    while (u.path.length && remaining > 1e-9) {
      const next = u.path[0], size = this.state.size;
      const x = Math.floor(u.x), y = Math.floor(u.y), nx = Math.floor(next.x), ny = Math.floor(next.y);
      // Construction or a locked gate can invalidate a cached A* edge before
      // its next refresh. Preserve the planner's diagonal corner restriction.
      if (grid[ny * size + nx] || x !== nx && y !== ny && (grid[y * size + nx] || grid[ny * size + x])) { u.path = []; u.pathTimer = 0; break; }
      const dx = next.x - u.x, dy = next.y - u.y, length = Math.hypot(dx, dy);
      if (length > 1e-9) u.facing = dx - dy >= 0 ? 1 : -1;
      if (length <= remaining) {
        u.x = next.x; u.y = next.y; remaining -= length; u.path.shift();
        if (!u.path.length) u.pathTimer = 0;
      } else { u.x += dx / length * remaining; u.y += dy / length * remaining; remaining = 0; }
    }
    return false;
  }
  private enemyInRange(e: Unit | Building, radius: number, minimum = 0, eligible?: (target: Unit | Building) => boolean): Unit | Building | undefined {
    let nearest: Unit | Building | undefined, best = radius;
    for (const target of [...this.state.units, ...this.state.buildings]) {
      if (target.owner === e.owner || target.hp <= 0 || target.entity === 'unit' && target.garrisonedIn || !this.isVisible(target, e.owner) || eligible && !eligible(target)) continue;
      const d = entityDistance(e, target); if (d >= minimum && d <= best) { nearest = target; best = d; }
    }
    return nearest;
  }
  private updateUnit(u: Unit, dt: number) {
    const attackDt = Math.max(0, dt - Math.max(0, u.cooldown));
    u.cooldown = Math.max(0, u.cooldown - dt);
    const p = this.state.players[u.owner];
    const charge = unitCharge(u.kind, p);
    if (charge) {
      u.charge = Math.min(charge.maximum, (u.charge ?? charge.maximum) + dt * charge.maximum / charge.rechargeTime);
      if (charge.maximum - u.charge < 1e-9) u.charge = charge.maximum;
    }
    if (isMonk(u.kind)) u.faith = Math.min(100, u.faith + dt * (p.techs.includes('illumination') ? 6.6 : 3.3));
    if ((UNITS[u.kind].base ?? u.kind) === 'berserk') u.hp = Math.min(u.maxHp, u.hp + dt * BERSERK_REGEN_PER_SECOND);
    this.updateShelter(u);
    if (u.garrisonedIn) { u.attackWindup = null; const host = this.get(u.garrisonedIn); if (host) { u.x = host.x; u.y = host.y; if (host.entity === 'building') u.hp = Math.min(u.maxHp, u.hp + dt * garrisonHealRate(host.kind, this.state.players[host.owner])); } return; }
    const order = u.order;
    if (order.type === 'idle' || order.type === 'attackMove' || order.type === 'patrol' || order.type === 'guard') {
      // A standing route advances the defensive post until combat interrupts
      // it. Keep that post fixed throughout pursuit, including saved games.
      if (order.type !== 'idle' && !u.autoCombat) u.anchor = { x: u.x, y: u.y };
      if (isMonk(u.kind)) {
        const hurt = this.units(u.owner).find(t => t.id !== u.id && !t.garrisonedIn && t.hp < t.maxHp && !isMechanical(t.kind) && distance(u, t) < Math.max(6, healingRange(p)));
        if (hurt) { this.heal(u, hurt, dt); return; }
      } else if (u.kind !== 'villager' && UNITS[u.kind].attack > 0 && u.stance !== 'noAttack') {
        const stats = unitStats(u.kind, p), radius = u.stance === 'standGround' ? stats.range : Math.max(stats.range, 6);
        // Limit pursuit rather than weapon range, and filter before choosing
        // the nearest target so an ineligible enemy cannot mask another one.
        const eligible = u.stance === 'defensive' ? (target: Unit | Building) => entityDistance(u, target) <= stats.range || entityDistance(u.anchor, target) <= 6 : undefined;
        const enemy = this.enemyInRange(u, radius, stats.minRange ?? 0, eligible);
        if (enemy) { u.autoCombat = true; this.fight(u, enemy, dt, u.stance !== 'standGround', attackDt); return; }
      }
      u.attackWindup = null;
      // A chase path is not a path back to the post or along the interrupted
      // route. Replan immediately when automatic combat ends.
      if (u.autoCombat) { delete u.autoCombat; u.path = []; u.pathTimer = 0; }
      if (order.type === 'idle') { if (u.stance === 'defensive' && distance(u, u.anchor) > .7) this.move(u, u.anchor, dt); else if (u.orders.length) this.finish(u); return; }
    }
    if (order.type === 'move' || order.type === 'attackMove') { if (this.move(u, order, dt)) this.finish(u); return; }
    if (order.type === 'patrol') {
      if (this.move(u, order.returning ? order.origin : order, dt)) { if (u.orders.length) this.finish(u); else { order.returning = !order.returning; u.pathTimer = 0; } } return;
    }
    if (order.type === 'pack' || order.type === 'unpack') {
      if (u.kind !== 'trebuchet' || u.packed === (order.type === 'pack')) { this.finish(u); return; }
      u.work += dt; if (u.work >= trebuchetSetupTime(p)) { u.packed = order.type === 'pack'; this.finish(u); } return;
    }
    if (order.type === 'attackGround') { this.attackGround(u,order,dt,attackDt); return; }
    if (order.type === 'unload') { this.updateUnload(u, order, dt); return; }
    if (order.type === 'trade') { this.updateTrade(u, order, dt); return; }
    if (!('target' in order)) return;
    const target = this.get(order.target);
    if ((order.type === 'gather' || order.type === 'relic') && (target?.entity === 'resource' || !target && order.lastSeen)) {
      if (!target || !this.isVisible(target, u.owner)) {
        // Losing a moving resource must not reveal its new location or death.
        // Keep the original command while checking its last observed position.
        if (!order.lastSeen || this.move(u, order.lastSeen, dt, .8)) {
          if (u.orders.length || !u.carrying) this.finish(u); else this.returnResources(u, 0);
        }
        return;
      }
      order.lastSeen = { x: target.x, y: target.y };
    }
    if (order.type === 'attack' || order.type === 'convert') {
      if (target && target.entity !== 'resource' && target.owner === u.owner) { this.finish(u); return; }
      if (target && !isAlive(target) && this.isVisible(target, u.owner)) { this.finish(u); return; }
      if (!target || !isAlive(target) || !this.isVisible(target, u.owner) || target.entity === 'unit' && target.garrisonedIn) {
        if (order.lastSeen) this.transition(u, { type: 'attackMove', x: order.lastSeen.x, y: order.lastSeen.y });
        else this.finish(u);
        return;
      }
      order.lastSeen = { x: target.x, y: target.y };
    }
    if (!target || !isAlive(target) || target.entity === 'unit' && target.garrisonedIn) {
      if (order.type === 'gather') {
        if (u.orders.length) this.finish(u);
        else if (u.carrying > 0) this.returnResources(u, 0);
        else { const source = this.nearestResource(u, u.carryKind); this.transition(u, source ? { type: 'gather', target: source.id } : { type: 'idle' }); }
      } else if (order.type === 'return') this.returnResources(u, order.resume); else this.finish(u); return;
    }
    if (order.type === 'attack' && target.entity !== 'resource') {
      if (target.owner === u.owner) { this.finish(u); return; }
      this.fight(u, target, dt, true, attackDt); return;
    }
    if ((order.type === 'guard' || order.type === 'follow') && target.entity !== 'resource') { this.move(u, target, dt, 2, target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0); return; }
    if (order.type === 'board' && target.entity === 'unit') {
      if (!canBoard(u,target) || target.cargo.length >= cargoCapacity(target.kind,p)) { this.finish(u); return; }
      if (this.move(u,target,dt,1.5)) { target.cargo.push(u.id); u.garrisonedIn = target.id; u.x = target.x; u.y = target.y; this.transition(u,{type:'idle'}); }
      return;
    }
    if (order.type === 'repair' && u.kind === 'villager' && target.entity === 'unit' && target.owner === u.owner && isMechanical(target.kind)) {
      if (target.hp >= target.maxHp) { this.finish(u); return; }
      if (!this.move(u,target,dt,isShip(target.kind) ? 1.5 : .9)) return;
      const hp = Math.min(target.maxHp-target.hp,dt*3.125), cost: Cost = {};
      for (const [r,amount] of Object.entries(this.cost('unit',target.kind,u.owner))) cost[r as Resource] = amount * hp / target.maxHp * .5;
      if (this.pay(cost,u.owner)) target.hp += hp;
      return;
    }
    if (order.type === 'garrison' && target.entity === 'building') {
      const cap = garrisonCapacity(target.kind, p);
      if (target.owner !== u.owner || target.progress < 1 || !cap || target.garrison.length >= cap || !canGarrisonKind(u.kind, target.kind)) { this.finish(u); return; }
      if (this.move(u, target, dt, .9, BUILDINGS[target.kind].size / 2)) { this.deposit(u); u.garrisonedIn = target.id; target.garrison.push(u.id); u.x = target.x; u.y = target.y; this.finish(u); } return;
    }
    if (order.type === 'heal' && isMonk(u.kind) && target.entity === 'unit') { if (target.owner !== u.owner || target.hp >= target.maxHp || isMechanical(target.kind)) this.finish(u); else this.heal(u, target, dt); return; }
    if (order.type === 'convert' && isMonk(u.kind) && target.entity !== 'resource') { this.convert(u, target, dt); return; }
    if (order.type === 'relic' && isMonk(u.kind)) {
      if (target.entity === 'resource' && target.kind === 'relic' && !u.relicId) {
        if (!this.move(u, target, dt, .8)) return; u.relicId = target.id; target.amount = 0;
        const monastery = this.buildings(u.owner).filter(b => b.kind === 'monastery' && b.progress === 1).sort((a, b) => distance(u, a) - distance(u, b))[0];
        this.transition(u, monastery ? { type: 'relic', target: monastery.id } : { type: 'idle' });
      } else if (target.entity === 'building' && target.owner === u.owner && target.kind === 'monastery' && target.progress === 1 && u.relicId) {
        if (!this.move(u, target, dt, 1, BUILDINGS.monastery.size / 2)) return; target.relics.push(u.relicId); u.relicId = null; this.finish(u);
      } else this.finish(u); return;
    }
    if ((order.type === 'build' || order.type === 'repair') && target.entity === 'building' && u.kind === (BUILDINGS[target.kind].builder ?? 'villager') && target.owner === u.owner) {
      if (order.type === 'build' && target.progress >= 1) { if (['farm','fishTrap'].includes(target.kind) && !u.orders.length) this.transition(u, { type: 'gather', target: target.id }); else this.finish(u); return; }
      if (order.type === 'repair' && target.hp >= target.maxHp) { this.finish(u); return; }
      if (!this.move(u, target, dt, .85, BUILDINGS[target.kind].size / 2)) return;
      u.work += dt;
      if (order.type === 'build') {
        const builders = this.units(u.owner).filter(v => v.order.type === 'build' && v.order.target === target.id && entityDistance(v, target) <= .9).length;
        const added = Math.min(1 - target.progress, dt / BUILDINGS[target.kind].buildTime * constructionRate(target.kind, p, u.kind) * (1 + Math.max(0, builders - 1) / 3) / Math.max(1, builders));
        target.progress += added; target.hp = Math.min(target.maxHp, target.hp + added * target.maxHp);
        if (target.progress >= 1 - 1e-8) { target.progress = 1; completeNomadTown(this, target); this.rebuildGrid(); this.notify(BUILDINGS[target.kind].name + ' completed.', 'success', target, target.owner); this.state.effects.push({ kind: 'complete', x: target.x, y: target.y, life: 1.4, maxLife: 1.4 }); }
      } else {
        const hp = Math.min(target.maxHp - target.hp, dt * target.maxHp / (BUILDINGS[target.kind].buildTime * .5)), cost: Cost = {};
        for (const [r, amount] of Object.entries(this.cost('building', target.kind, u.owner))) cost[r as Resource] = amount * .5 * hp / target.maxHp;
        if (this.pay(cost, u.owner)) target.hp += hp;
      } return;
    }
    if (order.type === 'return' && target.entity === 'building') {
      if (!isDropoff(u, target)) { this.returnResources(u, order.resume); return; }
      if (!this.move(u, target, dt, .9, BUILDINGS[target.kind].size / 2)) return;
      this.deposit(u); if (u.orders.length) { this.finish(u); return; }
      const source = this.get(order.resume), replacement = source && this.isVisible(source, u.owner) && canGather(u,source) && (source.entity === 'building' && source.autoReseed || isGatherable(source)) ? source : this.nearestResource(u, u.carryKind);
      this.transition(u, replacement ? { type: 'gather', target: replacement.id } : { type: 'idle' }); return;
    }
    if (order.type === 'gather' && canGather(u, target)) {
      const resource = target.entity === 'resource' ? target.resource : 'food';
      if (u.carrying > 0 && u.carryKind !== resource) { this.returnResources(u, target.id); return; } u.carryKind = resource;
      if (target.entity === 'building') {
        if (this.farmOccupied(target.id, u.id)) { const replacement = this.nearestResource(u, 'food'); this.transition(u, replacement ? { type: 'gather', target: replacement.id } : { type: 'idle' }); return; }
        if (target.progress < 1) { this.transition(u, { type: 'build', target: target.id }); return; }
        if (target.amount <= 0 && target.autoReseed) {
          const paidCost = this.cost('building', target.kind, u.owner);
          if (this.pay(paidCost, u.owner)) {
            target.progress = 0; target.hp = 1; target.paidCost = paidCost;
            target.amount = target.kind === 'fishTrap' ? 715 : farmFood(p);
            this.transition(u, { type: 'build', target: target.id }); return;
          }
          // Deliver the final load once, then wait by the source for wood.
          // Empty return trips waste time and repeatedly restart this order.
          if (u.carrying > 0) this.returnResources(u, target.id);
          else this.move(u, target, dt, .4, BUILDINGS[target.kind].size / 2);
          return;
        }
      }
      if (u.carrying >= carryCapacity(p, target, u.kind) - 1e-6 || target.amount <= 0) { this.returnResources(u, target.id); return; }
      if (target.entity === 'resource' && (target.hp ?? 0) > 0) {
        const range = target.kind === 'sheep' ? .8 : 4;
        if (!this.move(u, target, dt, range)) return;
        if (u.cooldown <= 0) { target.hp! -= target.kind === 'sheep' ? 7 : target.kind === 'boar' && p.civilization === 'goths' ? 8 : 3; target.target = u.id; target.destination = null; u.cooldown = 2; this.state.effects.push({ kind: 'arrow', x: u.x, y: u.y, tx: target.x, ty: target.y, life: .32, maxLife: .32, owner: u.owner }); }
        return;
      }
      const half = target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0;
      if (!this.move(u, target, dt, target.entity === 'resource' ? 1.15 : .4, half)) return;
      // The older extracted hunting effect pairs +23% productivity with a
      // compensating work-rate multiplier. Current help says "20% longer";
      // precise current-build rounding and decay interactions need validation.
      const gothHunter = p.civilization === 'goths' && u.kind === 'villager' && (target.kind === 'boar' || target.kind === 'deer');
      const productivity = gothHunter ? 1.23 : 1, workRate = gothHunter ? .813008 : 1;
      const amount = Math.min(target.amount * productivity, gatherRate(p, target, u.kind) * workRate * productivity * dt, carryCapacity(p, target, u.kind) - u.carrying);
      u.work += dt; u.carrying += amount; target.amount = Math.max(0, target.amount - amount / productivity);
      if (target.amount <= 1e-8) { target.amount = 0; this.rebuildGrid(); } return;
    }
    this.finish(u);
  }
  farmOccupied(id: number, except: number): boolean { return this.state.units.some(u => u.hp > 0 && u.id !== except && (u.order.type === 'gather' && u.order.target === id && u.id < except || u.order.type === 'return' && u.order.resume === id)); }
  nearestResource(u: Unit, kind: Resource): ResourceNode | Building | undefined {
    const candidates: (ResourceNode | Building)[] = this.state.nodes.filter(n => this.isVisible(n, u.owner) && canGather(u,n) && n.resource === kind && n.amount > 0);
    if (kind === 'food') candidates.push(...this.buildings(u.owner).filter(b => canGather(u,b) && b.progress === 1 && (b.amount > 0 || b.autoReseed && this.canAfford(this.cost('building',b.kind,u.owner),u.owner)) && !this.farmOccupied(b.id, u.id)));
    return candidates.sort((a, b) => entityDistance(u, a) - entityDistance(u, b)).find(e => this.canReach(u,e,1.15,e.entity === 'building' ? BUILDINGS[e.kind].size/2 : 0));
  }
  private returnResources(u: Unit, resume: number) {
    const drop = this.buildings(u.owner).filter(b => isDropoff(u,b)).sort((a, b) => entityDistance(u, a) - entityDistance(u, b)).find(b => this.canReach(u,b,.9,BUILDINGS[b.kind].size/2));
    this.transition(u, drop ? { type: 'return', target: drop.id, resume } : { type: 'idle' });
  }
  private deposit(u: Unit) { const p = this.state.players[u.owner]; p.resources[u.carryKind] += u.carrying; p.gathered[u.carryKind] += u.carrying; u.carrying = 0; }
  private heal(u: Unit, target: Unit, dt: number) { const p = this.state.players[u.owner]; if (this.move(u, target, dt, healingRange(p))) target.hp = Math.min(target.maxHp, target.hp + dt * (p.civilization === 'byzantines' ? 5 : 2.5)); }
  private convert(u: Unit, target: Unit | Building, dt: number) {
    const p = this.state.players[u.owner], enemy = this.state.players[target.owner], techs = p.techs;
    if (target.owner === u.owner || u.relicId || target.entity === 'building' && (['townCenter', 'castle', 'wall', 'palisade', 'palisadeGate', 'gate', 'wonder'].includes(target.kind) || !techs.includes('redemption')) || target.entity === 'unit' && (['king','commander'].includes(target.kind) || isMonk(target.kind) && !techs.includes('atonement') || UNITS[target.kind].class === 'siege' && target.kind !== 'siegeTower' && !techs.includes('redemption'))) { this.finish(u); return; }
    if (u.faith < 99.999) return;
    if (!this.move(u, target, dt, target.entity === 'building' || target.kind === 'siegeTower' ? .9 : unitStats(u.kind, p).range, target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0)) { u.work = 0; return; }
    u.work += dt;
    if (u.work + 1e-8 < conversionTime(u, target, this.state)) return;
    const oldOwner = target.owner;
    if (!techs.includes('theocracy')) for (const monk of this.units(u.owner)) if (isMonk(monk.kind) && monk.order.type === 'convert' && monk.order.target === target.id && distance(monk, target) <= unitStats(monk.kind, p).range) monk.faith = 0;
    u.faith = 0;
    if (target.entity === 'unit' && enemy.techs.includes('heresy')) {
      // Keep ownership and use normal death cleanup for relics and passengers.
      // The converter spends faith even though it gains no surviving unit.
      this.damage(target, target.hp, { owner: u.owner }); this.finish(u);
      this.notify(UNITS[target.kind].name + ' died rather than changing sides.', 'battle', target, u.owner);
      this.notify('Heresy prevented an enemy conversion.', 'info', target, oldOwner);
      return;
    }
    if (target.entity === 'building') {
      this.retainHousing(target);
      this.ungarrison(target.id, true);
      for (const q of target.queue) if (q.type === 'tech') enemy.research = enemy.research.filter(t => t !== q.kind);
      target.queue = []; target.rally = null; target.rallyTarget = null; target.attackTarget = null;
    } else { this.setOrder(target, { type: 'idle' }); for (const id of target.cargo) { const passenger = this.get(id); if (passenger?.entity === 'unit') { passenger.owner = u.owner; refreshStats(passenger,p); this.setOrder(passenger,{ type: 'idle' }); } } }
    target.owner = u.owner; refreshStats(target, p); this.rebuildGrid(); this.finish(u);
    const name = target.entity === 'unit' ? UNITS[target.kind].name : BUILDINGS[target.kind].name;
    this.notify('Converted ' + name + '.', 'success', target, u.owner); this.notify('Enemy converted ' + name + '.', 'battle', target, oldOwner);
  }
  private readyRangedShot(u: Unit, target: number | null, point: Point, weapon: RangedWeapon, dt: number): boolean {
    if (u.cooldown > 1e-8) return false;
    if (u.attackWindup?.target !== target || target === null && u.attackWindup && distance(u.attackWindup.point, point) > .01) u.attackWindup = null;
    u.attackWindup ??= { target, point: { x: point.x, y: point.y }, elapsed: 0 };
    u.attackWindup.elapsed += weapon.delay ? dt : 0;
    if (u.attackWindup.elapsed + 1e-8 < weapon.delay) return false;
    // Reload includes the firing animation; cancelling before release fires no shot.
    u.cooldown = Math.max(0, unitStats(u.kind, this.state.players[u.owner], u).cooldown - u.attackWindup.elapsed);
    u.attackWindup = null; return true;
  }
  private launchUnitVolley(source: Unit, point: Point, target: Unit | Building | null, weapon: RangedWeapon, ground = false) {
    const volley = UNIT_VOLLEYS[source.kind];
    for (let i = 0; i < (volley?.count ?? 1); i++) {
      // Each shot has independent flight, collision and saved state. The source
      // uses a recorded or explicitly provisional XY spawn area; native release spacing is unverified.
      const angle = 2 * Math.PI * (i - 1) / Math.max(1, (volley?.count ?? 1) - 1);
      const origin = i && volley ? {
        x: Math.max(0, Math.min(this.state.size - .001, source.x + Math.cos(angle) * volley.spawn[0] / 2)),
        y: Math.max(0, Math.min(this.state.size - .001, source.y + Math.sin(angle) * volley.spawn[1] / 2)),
      } : source;
      const secondary = i > 0 && (UNITS[source.kind].base ?? source.kind) === 'longship' ? LONGSHIP_SECONDARY_ATTACKS : undefined;
      this.launchProjectile(source, point, target, weapon, ground, origin, secondary);
    }
  }
  private launchProjectile(source: Unit | Building, point: Point, target: Unit | Building | null, weapon: RangedWeapon, ground = false, origin: Point = source, attacks?: Projectile['attacks']) {
    const p = this.state.players[source.owner];
    const spanishCannon = p.civilization === 'spanish' && source.entity === 'unit' && (UNITS[source.kind].base ?? source.kind) === 'cannonGalleon';
    if (spanishCannon) weapon = { ...weapon, speed: 7 };
    let aim = { x: point.x, y: point.y };
    if (target?.entity === 'unit' && (spanishCannon || weapon.ballistics && p.techs.includes('ballistics')) && target.path.length) {
      const next = target.path[0], length = distance(next, target), speed = unitStats(target.kind, this.state.players[target.owner], target).speed;
      if (length > .001) aim = interceptPoint(origin, aim, { x: (next.x - target.x) / length * speed, y: (next.y - target.y) / length * speed }, weapon.speed);
    }
    const accuracy = source.entity === 'unit' ? unitStats(source.kind, p, source).accuracy : weapon.accuracy;
    if (!ground && accuracy < 100 && randomShot(this.state) * 100 >= accuracy) {
      // Circular scatter is provisional; the primary data supplies hit percentage,
      // while dispersion and speed come from the separately pinned full extraction.
      const angle = randomShot(this.state) * Math.PI * 2, radius = Math.sqrt(randomShot(this.state)) * weapon.dispersion * distance(origin, aim);
      aim.x += Math.cos(angle) * radius; aim.y += Math.sin(angle) * radius;
    }
    const def = source.entity === 'unit' ? unitStats(source.kind, p, source) : undefined;
    const splash = def?.splash ?? (source.entity === 'building' ? buildingStats(source.kind, p).splash : undefined);
    if (weapon.piercing && source.entity === 'unit') {
      const length = distance(source, aim), range = Math.max(length, unitStats(source.kind, p, source).range);
      // Provisional travel cap: native extra reach beyond attack range is unverified.
      if (length > 1e-8) aim = { x: source.x + (aim.x - source.x) / length * range, y: source.y + (aim.y - source.y) / length * range };
    }
    this.state.projectiles.push({
      id: this.state.nextId++, sourceId: source.id, owner: source.owner, target: target?.id ?? null,
      x: origin.x, y: origin.y, tx: aim.x, ty: aim.y, elapsed: 0, duration: Math.max(.05, distance(origin, aim) / weapon.speed),
      attacks: { ...(attacks ?? combatStats(source, p).attacks) }, radius: weapon.radius, blastRadius: splash ?? (ground ? .35 : 0),
      splashAllies: ground || !!def?.splashAllies, splashScale: weapon.blastScale, ground, hitIds: weapon.piercing ? [] : null,
      volley: 1,
      ...(ground && def?.cutsTrees ? { cutsTrees: def.cutsTrees } : {}),
      visual: source.entity === 'building' && source.kind === 'bombardTower' && p.techs.includes('greekFire') ? 'fire' : weapon.visual, arc: weapon.arc,
    });
  }
  private projectileHit(shot: Projectile, target: Unit | Building, multiplier: number) {
    const damage = classDamage(shot.attacks, combatStats(target, this.state.players[target.owner]).armors) * multiplier * shot.volley;
    this.damage(target, damage, shot);
    if (target.entity === 'unit' && target.hp > 0 && target.kind === 'villager' && target.stance !== 'noAttack' && target.order.type === 'idle') {
      const source = this.get(shot.sourceId);
      if (source && source.entity !== 'resource' && source.hp > 0 && source.owner !== target.owner) this.transition(target, { type: 'attack', target: source.id });
    }
  }
  private updateProjectiles(dt: number) {
    const flying: Projectile[] = [];
    for (const shot of this.state.projectiles) {
      const previous = projectilePosition(shot);
      shot.elapsed = Math.min(shot.duration, shot.elapsed + dt);
      if (shot.hitIds !== null) {
        const point = projectilePosition(shot);
        for (const target of [...this.state.units, ...this.state.buildings]) {
          if (target.hp <= 0 || target.owner === shot.owner || target.id === shot.sourceId || shot.hitIds.includes(target.id) || target.entity === 'unit' && target.garrisonedIn) continue;
          const hit = target.entity === 'unit'
            ? segmentHitsCircle(previous, point, target, shot.radius + unitRadius(target.kind))
            : segmentHitsBox(previous, point, target, BUILDINGS[target.kind].size / 2, shot.radius);
          if (!hit) continue;
          shot.hitIds.push(target.id);
          this.projectileHit(shot, target, target.id === shot.target ? 1 : .5);
          this.state.effects.push({ kind: 'hit', x: target.x, y: target.y, life: .2, maxLife: .2, owner: shot.owner });
        }
        if (shot.elapsed + 1e-8 < shot.duration) flying.push(shot);
        continue;
      }
      if (shot.elapsed + 1e-8 < shot.duration) { flying.push(shot); continue; }
      const point = { x: shot.tx, y: shot.ty };
      const targets = [...this.state.units, ...this.state.buildings].filter(t => t.hp > 0 && t.id !== shot.sourceId && !(t.entity === 'unit' && t.garrisonedIn));
      const overlaps = (t: Unit | Building, radius: number) => entityDistance(point, t) <= radius + (t.entity === 'unit' ? unitRadius(t.kind) : 0);
      const intended = targets.find(t => t.id === shot.target && t.owner !== shot.owner && overlaps(t, shot.radius));
      const direct = intended ?? targets.find(t => t.owner !== shot.owner && overlaps(t, shot.radius));
      for (const target of targets) {
        if (target.owner === shot.owner && !shot.splashAllies) continue;
        const primary = !shot.ground && target === direct;
        if (!primary && (!shot.blastRadius || !overlaps(target, shot.blastRadius))) continue;
        const multiplier = shot.ground || primary && target === intended ? 1 : primary && !shot.blastRadius ? .5 : shot.splashScale;
        this.projectileHit(shot, target, multiplier);
      }
      if (shot.cutsTrees) {
        const trees = this.state.nodes.filter(n => n.kind === 'tree' && n.amount > 0 && distance(n, point) <= (shot.cutsTrees === 'area' ? shot.blastRadius : .8)).sort((a, b) => distance(a, point) - distance(b, point));
        for (const tree of shot.cutsTrees === 'single' ? trees.slice(0, 1) : trees) tree.amount = 0;
        if (trees.length) this.rebuildGrid();
      }
      this.state.effects.push({ kind: 'hit', x: point.x, y: point.y, tx: point.x, ty: point.y, life: .25, maxLife: .25, owner: shot.owner });
    }
    this.state.projectiles = flying;
  }
  private attackGround(u: Unit, point: Point, dt: number, attackDt: number) {
    const d = unitStats(u.kind,this.state.players[u.owner],u), range = distance(u,point);
    if (!d.attackGround) { this.finish(u); return; }
    if (range > d.range) { this.move(u,point,dt,d.range); return; }
    if (range < (d.minRange ?? 0)) { u.attackWindup = null; return; }
    u.path = []; u.facing = point.x-u.x-(point.y-u.y) >= 0 ? 1 : -1;
    if (u.kind === 'trebuchet' && u.packed) { u.work += dt; if (u.work < trebuchetSetupTime(this.state.players[u.owner])) return; u.packed = false; u.work = 0; }
    const weapon = UNIT_WEAPONS[u.kind];
    if (weapon && this.readyRangedShot(u, null, point, weapon, attackDt)) this.launchUnitVolley(u, point, null, weapon, true);
  }
  private fight(u: Unit, target: Unit | Building, dt: number, chase = true, attackDt = dt) {
    const p = this.state.players[u.owner], d = unitStats(u.kind, p), range = entityDistance(u, target);
    if (d.attack <= 0 || u.relicId) return;
    if (range > d.range) {
      u.attackWindup = null;
      const charge = d.charge, boosted = charge && (u.charge ?? charge.maximum) >= charge.maximum && target.entity === 'unit' && range >= charge.minimumRange && range <= charge.range;
      if (chase) this.move(u, target, dt, d.range, target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0, boosted ? charge.speedMultiplier : 1);
      return;
    }
    if (range < (d.minRange ?? 0)) { u.attackWindup = null; return; }
    u.path = []; u.facing = target.x - u.x - (target.y - u.y) >= 0 ? 1 : -1;
    if (u.kind === 'trebuchet' && u.packed) { u.work += dt; if (u.work < trebuchetSetupTime(p)) return; u.packed = false; u.work = 0; }
    const weapon = UNIT_WEAPONS[u.kind];
    if (weapon) { if (this.readyRangedShot(u, target.id, target, weapon, attackDt)) this.launchUnitVolley(u, target, target, weapon); return; }
    const gold = combatGoldRate(u, target) * dt;
    if (gold) { p.resources.gold += gold; p.gathered.gold += gold; }
    if (u.cooldown > 0) return;
    if (isFireShip(u.kind) && p.techs.includes('siphons') && target.entity === 'unit' && target.owner !== u.owner && (u.charge ?? 1) >= 1) {
      // An additional aimed burst on a ready normal attack. Native replacement,
      // homing and impact geometry remain separate acceptance gaps.
      u.charge = 0;
      this.state.projectiles.push({ id: this.state.nextId++, sourceId: u.id, owner: u.owner, target: target.id,
        x: u.x, y: u.y, tx: target.x, ty: target.y, elapsed: 0, duration: Math.max(.05, distance(u, target) / SIPHON_BURST.speed),
        attacks: { ...SIPHON_BURST.attacks }, radius: .1, blastRadius: SIPHON_BURST.blastRadius, splashAllies: false,
        splashScale: 1, ground: false, hitIds: null, volley: 1, visual: 'fire', arc: SIPHON_BURST.arc });
    }
    this.damage(target, attackDamage(u, target, this.state), u);
    if (d.charge && (u.charge ?? d.charge.maximum) >= d.charge.maximum) u.charge = 0;
    const splash = d.splash ?? 0;
    if (splash) for (const other of [...this.state.units, ...this.state.buildings]) if (other.id !== target.id && other.id !== u.id && other.hp > 0 && !(other.entity === 'unit' && other.garrisonedIn) && entityDistance(target, other) < splash && (d.splashAllies || other.owner !== u.owner)) this.damage(other, d.suicide ? attackDamage(u,other,this.state) : d.class === 'siege' ? attackDamage(u, other, this.state) * .5 : 5, u);
    if (d.suicide) { u.hp = 0; this.state.players[u.owner].lost++; }
    u.cooldown = d.cooldown;
    this.state.effects.push({ kind: d.range > 2 ? 'arrow' : 'hit', x: u.x, y: u.y, tx: target.x, ty: target.y, life: .32, maxLife: .32, owner: u.owner });
    if (target.entity === 'unit' && target.hp > 0 && target.stance !== 'noAttack' && !isMonk(target.kind) && target.order.type === 'idle') { if (target.kind === 'villager') this.transition(target, { type: 'attack', target: u.id }); }
  }
  private damage(target: Unit | Building, amount: number, attacker: { owner: Owner; entity?: string; id?: number }) {
    // classDamage applies the base-hit minimum before collateral multipliers.
    // Reapplying it here would turn a quarter-strength splash hit into full damage.
    if (target.hp <= 0 || amount <= 0) return; target.hp -= amount;
    if (this.state.time - target.lastHit > 15 && !this.state.events.some(e => (e.owner ?? 1) === target.owner && e.type === 'battle' && this.state.time - e.time < 12)) this.notify('Your forces are under attack!', 'battle', target, target.owner);
    target.lastHit = this.state.time;
    if (target.hp <= 0) {
      if (target.entity === 'building') this.retainHousing(target);
      if (attacker.owner !== target.owner) this.state.players[attacker.owner].kills++; this.state.players[target.owner].lost++;
      // Only the Jaguar landing the lethal hit earns a stack. Economic units
      // and buildings do not qualify; Monks, transports and Kings do.
      if (attacker.owner !== target.owner && attacker.entity === 'unit' && attacker.id !== undefined && target.entity === 'unit' && !['villager', 'fishingShip', 'tradeCart', 'tradeCog'].includes(target.kind)) {
        const killer = this.get(attacker.id);
        if (killer?.entity === 'unit' && (UNITS[killer.kind].base ?? killer.kind) === 'jaguarWarrior') killer.militaryKills = Math.min(4, (killer.militaryKills ?? 0) + 1);
      }
      if (target.entity === 'unit') this.sinkingBlast(target);
      this.state.effects.push({ kind: 'death', x: target.x, y: target.y, life: 1.1, maxLife: 1.1 });
      if (target.entity === 'building') for (const viewer of [1, 2] as Owner[]) if (target.owner === viewer || this.isVisible(target, viewer)) this.notify((target.owner !== viewer ? 'Enemy ' : '') + BUILDINGS[target.kind].name + ' destroyed.', target.owner === viewer ? 'battle' : 'success', target, viewer);
    }
  }
  private sinkingBlast(source: Unit) {
    if (!hasSinkingBlast(source.kind, this.state.players[source.owner])) return;
    // Apply once at lethal damage or explicit deletion. The dead source cannot
    // be damaged again, so chained ship explosions cannot repeat its payload.
    for (const target of [...this.state.units, ...this.state.buildings]) {
      if (target.hp <= 0 || target.owner === source.owner || target.entity === 'unit' && target.garrisonedIn || entityDistance(source, target) > SINKING_BLAST.radius) continue;
      this.damage(target, classDamage(SINKING_BLAST.attacks, combatStats(target, this.state.players[target.owner]).armors), source);
    }
    this.state.effects.push({ kind: 'hit', x: source.x, y: source.y, tx: source.x, ty: source.y, life: .6, maxLife: .6, owner: source.owner });
  }
  private updateBuilding(b: Building, dt: number) {
    b.cooldown = Math.max(0, b.cooldown - dt);
    if (isGate(b.kind)) b.gateOpen = !b.gateLocked && (this.units(b.owner).some(u => !u.garrisonedIn && entityDistance(u, b) < 1.5) || this.state.nodes.some(n => n.kind === 'sheep' && n.owner === b.owner && n.hp! > 0 && n.amount > 0 && entityDistance(n, b) < 1.5));
    if (b.relics.length) { const p = this.state.players[b.owner], gold = b.relics.length * relicGoldRate(this.state, b.owner) * dt; p.resources.gold += gold; p.gathered.gold += gold; }
    const stats = buildingStats(b.kind, this.state.players[b.owner]);
    const volley = stats.attack && b.cooldown <= 1e-8 ? buildingVolley(b, this.state) : 0;
    if (volley) {
      const profile = garrisonProfile(b.kind, this.state.players[b.owner])!;
      const min = this.state.players[b.owner].techs.includes('murderHoles') ? 0 : profile.minRange;
      const focus = b.attackTarget ? this.get(b.attackTarget) : undefined;
      const valid = focus && focus.entity !== 'resource' && focus.owner !== b.owner && focus.hp > 0 && !(focus.entity === 'unit' && focus.garrisonedIn) && this.isVisible(focus, b.owner);
      if (!valid) b.attackTarget = null;
      const target = valid && entityDistance(b,focus) <= stats.range && entityDistance(b,focus) >= min ? focus : this.enemyInRange(b, stats.range, min);
      const weapon = BUILDING_WEAPONS[b.kind];
      if (target && weapon) {
        for (let i = 0; i < volley; i++) {
          // A deterministic spread inside the extracted spawn area. Exact native
          // placement, secondary damage profiles and release spacing are unverified.
          const angle = 2 * Math.PI * (i - 1) / Math.max(1, volley - 1);
          const origin = i ? { x: Math.max(0, Math.min(this.state.size - .001, b.x + Math.cos(angle) * profile.spawn[0] / 2)), y: Math.max(0, Math.min(this.state.size - .001, b.y + Math.sin(angle) * profile.spawn[1] / 2)) } : b;
          this.launchProjectile(b, target, target, weapon, false, origin);
        }
        b.cooldown = profile.reload;
      }
    }
    const job = b.queue[0]; if (!job || job.type === 'unit' && this.population(b.owner) >= this.capacity(b.owner)) return;
    job.elapsed += dt; if (job.elapsed + 1e-8 < job.duration) return;
    if (job.type === 'unit') {
      const kind = upgradedUnit(job.kind as UnitKind, this.state.players[b.owner]);
      const hold = b.rallyTarget === b.id && unitHasProducer(kind, b.kind) && b.garrison.length < garrisonCapacity(b.kind, this.state.players[b.owner]);
      const spawn = hold ? b : this.spawnPoint(b, kind);
      if (!spawn) { job.elapsed = job.duration; return; }
      const u = this.addUnit(kind, b.owner, spawn.x, spawn.y);
      if (hold) { u.garrisonedIn = b.id; b.garrison.push(u.id); }
      else this.followRally(u, b);
      this.notify(UNITS[u.kind].name + ' ready.', 'success', u, b.owner);
    } else this.completeResearch(b.owner, job.kind as Tech, true);
    b.queue.shift();
  }
  private updateCastleHealing(dt: number) {
    // Stronghold's older Castle task records 30 HP/minute and range 7.
    // Center distance, no stacking, and ungarrisoned infantry are this engine's
    // explicit interpretation; native current-build geometry is unverified.
    const castles = this.state.buildings.filter(b => b.kind === 'castle' && b.hp > 0 && b.progress === 1 && this.state.players[b.owner].techs.includes('stronghold'));
    if (!castles.length) return;
    for (const u of this.state.units) if (u.hp > 0 && u.hp < u.maxHp && !u.garrisonedIn && isInfantry(u.kind) && castles.some(b => b.owner === u.owner && distance(b, u) <= 7)) u.hp = Math.min(u.maxHp, u.hp + .5 * dt);
  }
  private updateAnimals(dt: number) {
    for (const n of this.state.nodes) {
      if (!['sheep', 'boar', 'deer'].includes(n.kind)) continue;
      if (n.amount <= 0 || (n.hp ?? 0) <= 0) { n.amount = Math.max(0, n.amount - dt * (n.kind === 'deer' ? DEER.decay : n.kind === 'sheep' ? .25 : .4)); stopHerd(n); n.target = null; delete n.deer; continue; }
      if (n.kind === 'deer') { updateDeer(n, this.state.units, this.state.size, this.blocked, dt); continue; }
      if (n.kind === 'sheep') {
        if (n.sheepMotion) n.sheepMotion.moving = false;
        const protectedByCelt = n.owner && this.state.players[n.owner].civilization === 'celts' && this.state.units.some(u => u.owner === n.owner && !u.garrisonedIn && u.hp > 0 && distance(u, n) < (unitStats(u.kind, this.state.players[u.owner]).vision ?? (u.kind === 'villager' ? 4 : 6)));
        if (!protectedByCelt) {
          const near = this.state.units.filter(u => !u.garrisonedIn && u.hp > 0 && distance(u, n) < 3).sort((a, b) => distance(a, n) - distance(b, n))[0];
          if (near && near.owner !== n.owner) { n.owner = near.owner; stopHerd(n); }
        }
        if (n.destination && moveAnimal(n, n.destination, .7, dt, this.state.size, n.owner ? this.grids[n.owner] : this.blocked)) {
          n.destination = n.herdQueue?.shift() ?? null;
          if (!n.herdQueue?.length) delete n.herdQueue;
        }
        continue;
      }
      const target = n.target ? this.get(n.target) : undefined;
      if (target?.entity === 'unit' && target.hp > 0 && !target.garrisonedIn && !isShip(target.kind) && distance(n, target) < 15) {
        n.cooldown = Math.max(0, (n.cooldown ?? 0) - dt);
        if (distance(n, target) < .9 && animalLineClear(this.state.size, this.blocked, n, target) && !n.cooldown) { target.hp -= Math.max(1, 7 - unitStats(target.kind, this.state.players[target.owner]).armor); n.cooldown = 2; }
        moveAnimal(n, target, .96, dt, this.state.size, this.blocked, .7);
      } else { n.target = null; stopHerd(n); }
    }
  }
  private separateUnits() {
    const units = this.state.units.filter(u => u.hp > 0 && !u.garrisonedIn);
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j]; let dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (isShip(a.kind) !== isShip(b.kind)) continue;
      if (d >= .38) continue; if (d < .001) { dx = .01; dy = 0; d = .01; }
      const push = Math.min(.04, (.38 - d) / 2);
      for (const [u, direction] of [[a, 1], [b, -1]] as const) {
        const x = u.x + dx / d * push * direction, y = u.y + dy / d * push * direction;
        if (x > 0 && y > 0 && x < this.state.size && y < this.state.size && !this.gridFor(u)[Math.floor(y) * this.state.size + Math.floor(x)]) { u.x = x; u.y = y; }
      }
    }
  }
  private cleanup() {
    const dropRelic = (id: number, p: Point) => { const node = this.get(id); if (node?.entity === 'resource' && node.kind === 'relic') { Object.assign(node, this.openPoint(p)); node.amount = 1; } };
    for (const carrier of this.state.units) if (carrier.hp <= 0) { if (isLandCarrier(carrier.kind)) this.releaseLandCarrier(carrier); else for (const id of carrier.cargo) { const u = this.get(id); if (u?.entity === 'unit' && u.hp > 0) { u.hp = 0; this.state.players[u.owner].lost++; } } }
    for (const carrier of this.state.units) carrier.cargo = carrier.cargo.filter(id => this.state.units.some(u => u.id === id && u.hp > 0 && u.garrisonedIn === carrier.id));
    for (const u of this.state.units) if (u.hp <= 0 && u.relicId) dropRelic(u.relicId, u);
    for (const b of this.state.buildings) b.garrison = b.garrison.filter(id => this.state.units.some(u => u.id === id && u.hp > 0 && u.garrisonedIn === b.id));
    const dead = this.state.buildings.filter(b => b.hp <= 0);
    for (const b of dead) {
      for (const q of b.queue) if (q.type === 'tech') this.state.players[b.owner].research = this.state.players[b.owner].research.filter(t => t !== q.kind);
      for (const relic of b.relics) dropRelic(relic, b);
      this.ungarrison(b.id, true);
    }
    this.state.units = this.state.units.filter(u => u.hp > 0);
    if (dead.length) { this.state.buildings = this.state.buildings.filter(b => b.hp > 0); this.rebuildGrid(); }
  }
  private checkVictory(dt: number) {
    const { options } = this.state;
    const eliminated = (o: Owner) => this.state.players[o].resigned || (options.mode === 'regicide' ? !this.units(o).some(u => u.kind === 'king') : options.mode === 'suddenDeath' ? !this.buildings(o).some(b => b.kind === 'townCenter') : (options.victory === 'strongholds' ? !this.buildings(o).some(b => b.kind === 'townCenter' || o === 2 && b.kind === 'castle') : !this.units(o).length && !this.buildings(o).some(b => !['wall', 'gate', 'palisade', 'palisadeGate', 'farm', 'fishTrap'].includes(b.kind))));
    let winner: Owner | null = this.state.players[1].resigned ? 2 : this.state.players[2].resigned ? 1 : options.mode === 'campaign' ? scenarioWinner(this) : eliminated(1) ? 2 : eliminated(2) ? 1 : null;
    if (!['campaign', 'regicide', 'suddenDeath'].includes(options.mode) && options.victory === 'standard') for (const o of [1, 2] as Owner[]) {
      const timer = this.state.victoryTimers[o], bs = this.buildings(o);
      timer.wonder = bs.some(b => b.kind === 'wonder' && b.progress === 1) ? timer.wonder + dt : 0;
      const total = this.state.nodes.filter(n => n.kind === 'relic').length;
      timer.relic = total > 0 && bs.reduce((n, b) => n + b.relics.length, 0) === total ? timer.relic + dt : 0;
      const duration = standardVictoryDuration(this.state);
      if (timer.wonder >= duration || timer.relic >= duration) winner = o;
    }
    if (winner) { this.state.status = winner === 1 ? 'victory' : 'defeat'; for (const viewer of [1, 2] as Owner[]) this.notify(winner === viewer ? 'Victory! Your civilization prevails.' : 'Defeat. Your rival prevails.', winner === viewer ? 'success' : 'battle', undefined, viewer); }
  }
  updateFog() {
    const { size } = this.state;
    const sight = {1:new Uint8Array(size*size),2:new Uint8Array(size*size)};
    for (const owner of [1, 2] as Owner[]) {
      const p = this.state.players[owner];
      for (const e of [...this.units(owner).filter(u => !u.garrisonedIn), ...this.buildings(owner), ...this.state.nodes.filter(n => n.kind === 'sheep' && n.owner === owner && n.hp! > 0)]) {
        const radius = e.entity === 'unit' ? unitStats(e.kind, p).vision ?? (e.kind === 'villager' ? 4 : 6) : e.entity === 'building' ? buildingStats(e.kind, p).vision : 3;
        for (let y = Math.max(0, Math.floor(e.y - radius)); y <= Math.min(size - 1, e.y + radius); y++) for (let x = Math.max(0, Math.floor(e.x - radius)); x <= Math.min(size - 1, e.x + radius); x++) if (Math.hypot(x + .5 - e.x, y + .5 - e.y) < radius) sight[owner][y * size + x] = 1;
      }
    }
    for (const owner of [1, 2] as Owner[]) {
      const fog=fogFor(this.state,owner),other:Owner=owner===1?2:1,spies=this.state.options.mode!=='regicide'&&this.state.players[owner].techs.includes('spies');
      for(let i=0;i<fog.length;i++)fog[i]=sight[owner][i]||spies&&sight[other][i]?2:fog[i]>0?1:0;
      rememberBuildings(this.state, owner);
    }
  }
  serialize(): string { return JSON.stringify(this.state); }
  static deserialize(json: string): Game {
    const state = readSave(json), game = Object.create(Game.prototype) as Game;
    game.aiEnabled = true; game.state = state; game.blocked = new Uint8Array(state.size * state.size); game.waterBlocked = new Uint8Array(state.size * state.size); game.grids = { 1: new Uint8Array(state.size * state.size), 2: new Uint8Array(state.size * state.size) };
    game.state.effects = []; game.rebuildGrid(); game.updateFog(); return game;
  }
}
