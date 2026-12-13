import { AGE_NAMES, BUILDINGS, MAX_POPULATION, STARTING_RESOURCES, TECHS, UNITS } from './data';
import { generateMap, terrainAt } from './map';
import { findPath } from './pathfinding';
import type { Building, BuildingKind, Cost, Difficulty, Entity, GameState, Order, Owner, Player, Point, Resource, ResourceNode, Tech, Unit, UnitKind } from './types';

const emptyStockpile = () => ({ food: 0, wood: 0, gold: 0, stone: 0 });
const newPlayer = (): Player => ({ resources: { ...STARTING_RESOURCES }, age: 1, techs: [], research: [], gathered: emptyStockpile(), kills: 0, lost: 0 });
export const entityDistance = (a: Point, b: Entity): number => {
  const half = b.entity === 'building' ? BUILDINGS[b.kind].size / 2 : 0;
  return Math.hypot(Math.max(0, Math.abs(a.x - b.x) - half), Math.max(0, Math.abs(a.y - b.y) - half));
};
const isAlive = (entity: Entity): boolean => entity.entity === 'resource' ? entity.amount > 0 : entity.hp > 0;

export class Game {
  state: GameState;
  blocked: Uint8Array;

  constructor(seed = 803, difficulty: Difficulty = 'standard') {
    const { terrain, nodes } = generateMap(seed);
    this.state = {
      version: 1, seed, size: 60, terrain, nodes, units: [], buildings: [], fog: new Array(3600).fill(0),
      players: { 1: newPlayer(), 2: newPlayer() }, time: 0, nextId: Math.max(...nodes.map(n => n.id)) + 1, eventId: 1,
      events: [], effects: [], difficulty, status: 'playing', fogTimer: 0,
      ai: { nextThink: 5, nextRaid: difficulty === 'relaxed' ? 360 : difficulty === 'veteran' ? 150 : 240, raids: 0 },
    };
    this.blocked = new Uint8Array(3600);
    this.addBuilding('townCenter', 1, 15, 29);
    this.addBuilding('house', 1, 11, 32);
    this.addBuilding('house', 1, 18, 25);
    this.addBuilding('barracks', 1, 20.5, 30.5);
    this.addBuilding('mill', 1, 9, 27);
    this.addBuilding('farm', 1, 8, 30);
    this.addBuilding('farm', 1, 8, 32);
    this.addBuilding('lumberCamp', 1, 11, 20);
    const town = this.addBuilding('townCenter', 2, 44, 27);
    town.maxHp = town.hp = 2000;
    this.addBuilding('castle', 2, 45, 20);
    this.addBuilding('house', 2, 40, 28);
    this.addBuilding('house', 2, 47, 30);
    this.addBuilding('barracks', 2, 39.5, 25.5);
    this.addBuilding('mill', 2, 41, 21);
    this.addBuilding('farm', 2, 42, 30);
    this.addBuilding('farm', 2, 44, 31);
    this.addBuilding('lumberCamp', 2, 45, 16);
    // Clear resources beneath the deliberately authored starting settlements.
    this.state.nodes = this.state.nodes.filter(n => !this.state.buildings.some(b => entityDistance(n, b) < .4));
    for (const [x, y] of [[13, 32], [14, 32], [15, 32], [13, 25], [12, 24], [10, 22]]) this.addUnit('villager', 1, x + .5, y + .5);
    this.addUnit('scout', 1, 18.5, 32.5);
    this.addUnit('spearman', 1, 21.5, 33.5);
    this.addUnit('spearman', 1, 22.5, 33.5);
    for (const [x, y] of [[42, 25], [43, 24], [40, 22], [42, 32], [44, 33], [46, 17], [46, 18]]) this.addUnit('villager', 2, x + .5, y + .5);
    for (let i = 0; i < 3; i++) this.addUnit('spearman', 2, 40.5 + i, 31.5);
    this.rebuildGrid();
    for (const unit of this.state.units) Object.assign(unit, this.openPoint(unit));
    this.updateFog();
    this.notify('Welcome to the Borderlands. Your settlement awaits.', 'info');
  }

  addBuilding(kind: BuildingKind, owner: Owner, x: number, y: number, complete = true): Building {
    const def = BUILDINGS[kind];
    const b: Building = { entity: 'building', id: this.state.nextId++, kind, owner, x, y,
      hp: complete ? def.hp : 1, maxHp: def.hp, progress: complete ? 1 : 0, queue: [], rally: null, cooldown: 0, lastHit: -100, amount: kind === 'farm' ? 650 : 0 };
    this.state.buildings.push(b);
    return b;
  }

  addUnit(kind: UnitKind, owner: Owner, x: number, y: number): Unit {
    const unit: Unit = { entity: 'unit', id: this.state.nextId++, kind, owner, x, y, hp: UNITS[kind].hp,
      maxHp: UNITS[kind].hp, order: { type: 'idle' }, path: [], pathTimer: 0, cooldown: 0,
      work: 0, carrying: 0, carryKind: 'food', facing: 1, lastHit: -100 };
    this.state.units.push(unit);
    return unit;
  }

  get(id: number): Entity | undefined { return this.state.units.find(e => e.id === id) ?? this.state.buildings.find(e => e.id === id) ?? this.state.nodes.find(e => e.id === id); }
  units(owner: Owner): Unit[] { return this.state.units.filter(u => u.owner === owner && u.hp > 0); }
  buildings(owner: Owner): Building[] { return this.state.buildings.filter(b => b.owner === owner && b.hp > 0); }
  population(owner: Owner): number { return this.units(owner).length; }
  capacity(owner: Owner): number { return Math.min(MAX_POPULATION, this.buildings(owner).reduce((n, b) => n + (b.progress === 1 ? BUILDINGS[b.kind].population ?? 0 : 0), 0)); }
  reservedPopulation(owner: Owner): number { return this.population(owner) + this.buildings(owner).reduce((sum, b) => sum + b.queue.filter(q => q.type === 'unit').length, 0); }
  canAfford(cost: Cost, owner: Owner = 1): boolean { return Object.entries(cost).every(([key, value]) => this.state.players[owner].resources[key as Resource] >= value); }
  pay(cost: Cost, owner: Owner): boolean {
    if (!this.canAfford(cost, owner)) return false;
    for (const [key, value] of Object.entries(cost)) this.state.players[owner].resources[key as Resource] -= value;
    return true;
  }
  notify(text: string, type: 'info' | 'success' | 'warning' | 'battle' = 'info', point?: Point) {
    this.state.events.push({ id: this.state.eventId++, time: this.state.time, text, type, ...point });
    if (this.state.events.length > 60) this.state.events.shift();
  }

  rebuildGrid() {
    const { size } = this.state;
    this.blocked.fill(0);
    this.state.terrain.forEach((type, index) => { if (type === 2) this.blocked[index] = 1; });
    for (const n of this.state.nodes) if (n.amount > 0) this.blocked[Math.floor(n.y) * size + Math.floor(n.x)] = 1;
    for (const b of this.state.buildings) {
      if (b.hp <= 0 || b.kind === 'farm') continue;
      const half = BUILDINGS[b.kind].size / 2;
      for (let y = Math.floor(b.y - half); y < b.y + half; y++) for (let x = Math.floor(b.x - half); x < b.x + half; x++) if (x >= 0 && y >= 0 && x < size && y < size) this.blocked[y * size + x] = 1;
    }
  }

  isVisible(entity: Entity): boolean {
    if (entity.entity !== 'resource' && entity.owner === 1) return true;
    return this.state.fog[Math.floor(entity.y) * this.state.size + Math.floor(entity.x)] === 2;
  }
  isExplored(point: Point): boolean { return (this.state.fog[Math.floor(point.y) * this.state.size + Math.floor(point.x)] ?? 0) > 0; }

  canPlace(kind: BuildingKind, x: number, y: number, owner: Owner = 1): string | null {
    const def = BUILDINGS[kind], half = def.size / 2;
    if (this.state.players[owner].age < def.age) return `Requires ${AGE_NAMES[def.age - 1]}.`;
    if (!this.canAfford(def.cost, owner)) return 'Not enough resources.';
    for (let gy = Math.floor(y - half); gy < y + half; gy++) for (let gx = Math.floor(x - half); gx < x + half; gx++) {
      if (gx < 1 || gy < 1 || gx >= this.state.size - 1 || gy >= this.state.size - 1) return 'Build inside the map.';
      if (this.blocked[gy * this.state.size + gx] || terrainAt(this.state, gx, gy) === 3) return 'This site is obstructed.';
      if (owner === 1 && !this.isExplored({ x: gx, y: gy })) return 'Explore this area first.';
    }
    if (this.state.buildings.some(b => b.hp > 0 && Math.abs(b.x - x) < (BUILDINGS[b.kind].size + def.size) / 2 && Math.abs(b.y - y) < (BUILDINGS[b.kind].size + def.size) / 2)) return 'This site is occupied.';
    if (this.state.units.some(u => u.hp > 0 && Math.abs(u.x - x) < half && Math.abs(u.y - y) < half)) return 'Move units away from the building site.';
    return null;
  }

  place(kind: BuildingKind, x: number, y: number, builders: number[], owner: Owner = 1): Building | string {
    if (this.state.status !== 'playing') return 'The battle has ended.';
    const workers = builders.map(id => this.get(id)).filter((u): u is Unit => u?.entity === 'unit' && u.owner === owner && u.kind === 'villager' && u.hp > 0);
    if (!workers.length) return 'Select a villager to build.';
    const error = this.canPlace(kind, x, y, owner);
    if (error) return error;
    this.pay(BUILDINGS[kind].cost, owner);
    const building = this.addBuilding(kind, owner, x, y, false);
    this.rebuildGrid();
    workers.forEach(u => this.setOrder(u, { type: 'build', target: building.id }));
    if (owner === 1) this.notify(`${BUILDINGS[kind].name} foundation placed.`, 'info', building);
    return building;
  }

  train(buildingId: number, kind: UnitKind): string | null {
    const b = this.get(buildingId);
    if (this.state.status !== 'playing') return 'The battle has ended.';
    if (b?.entity !== 'building' || b.hp <= 0 || b.progress < 1) return 'Finish construction first.';
    const def = UNITS[kind];
    if (def.building !== b.kind) return 'Train this unit at its military building.';
    if (this.state.players[b.owner].age < def.age) return `Requires ${AGE_NAMES[def.age - 1]}.`;
    if (b.queue.length >= 5) return 'Production queue is full.';
    if (this.reservedPopulation(b.owner) >= this.capacity(b.owner)) return 'Population limit reached. Build another house.';
    if (!this.pay(def.cost, b.owner)) return 'Not enough resources.';
    b.queue.push({ kind, type: 'unit', elapsed: 0, duration: def.trainTime });
    return null;
  }

  research(buildingId: number, tech: Tech): string | null {
    const b = this.get(buildingId), def = TECHS[tech];
    if (this.state.status !== 'playing') return 'The battle has ended.';
    if (b?.entity !== 'building' || b.hp <= 0 || b.progress < 1 || b.kind !== def.building) return 'Select the right building to research this technology.';
    const player = this.state.players[b.owner];
    if (player.techs.includes(tech) || player.research.includes(tech)) return 'Technology already researched or queued.';
    if (player.age < def.age) return `Requires ${AGE_NAMES[def.age - 1]}.`;
    if (b.queue.length >= 5) return 'Production queue is full.';
    if (!this.pay(def.cost, b.owner)) return 'Not enough resources.';
    b.queue.push({ type: 'tech', kind: tech, elapsed: 0, duration: def.time });
    player.research.push(tech);
    return null;
  }

  cancelProduction(buildingId: number, index: number): boolean {
    const b = this.get(buildingId);
    if (b?.entity !== 'building' || b.owner !== 1 || !b.queue[index]) return false;
    const [job] = b.queue.splice(index, 1);
    const cost = job.type === 'unit' ? UNITS[job.kind as UnitKind].cost : TECHS[job.kind as Tech].cost;
    for (const [key, amount] of Object.entries(cost)) this.state.players[1].resources[key as Resource] += amount;
    if (job.type === 'tech') this.state.players[1].research = this.state.players[1].research.filter(t => t !== job.kind);
    return true;
  }

  setOrder(unit: Unit, order: Order) { unit.order = { ...order }; unit.path = []; unit.pathTimer = 0; unit.work = 0; }
  command(ids: number[], point: Point, targetId?: number, attackMove = false) {
    const target = targetId ? this.get(targetId) : undefined;
    const units = ids.map(id => this.get(id)).filter((e): e is Unit => e?.entity === 'unit' && e.owner === 1 && e.hp > 0);
    for (const [index, unit] of units.entries()) {
      if (target && isAlive(target) && this.isVisible(target) && target.entity !== 'resource' && target.owner === 2) this.setOrder(unit, { type: 'attack', target: target.id });
      else if (unit.kind === 'villager' && target?.entity === 'resource' && target.amount > 0 && this.isVisible(target)) this.setOrder(unit, { type: 'gather', target: target.id });
      else if (unit.kind === 'villager' && target?.entity === 'building' && target.owner === 1 && target.progress < 1) this.setOrder(unit, { type: 'build', target: target.id });
      else if (unit.kind === 'villager' && target?.entity === 'building' && target.owner === 1 && target.kind === 'farm' && target.amount > 0) this.setOrder(unit, { type: 'gather', target: target.id });
      else {
        const width = Math.ceil(Math.sqrt(units.length));
        const offset = units.length > 1 ? { x: (index % width - (width - 1) / 2) * .8, y: (Math.floor(index / width) - (width - 1) / 2) * .8 } : { x: 0, y: 0 };
        const destination = this.openPoint({ x: point.x + offset.x, y: point.y + offset.y });
        this.setOrder(unit, { type: attackMove ? 'attackMove' : 'move', ...destination });
      }
    }
    for (const id of ids) {
      const building = this.get(id);
      if (building?.entity === 'building' && building.owner === 1) building.rally = this.openPoint(point);
    }
  }

  openPoint(point: Point): Point {
    const { size } = this.state;
    const x = Math.max(1, Math.min(size - 2, Math.floor(point.x))), y = Math.max(1, Math.min(size - 2, Math.floor(point.y)));
    for (let r = 0; r < 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (nx > 0 && ny > 0 && nx < size - 1 && ny < size - 1 && !this.blocked[ny * size + nx]) return { x: nx + .5, y: ny + .5 };
    }
    return { x: x + .5, y: y + .5 };
  }

  tick(dt: number) {
    if (this.state.status !== 'playing' || !Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, .1);
    this.state.time += dt;
    for (const effect of this.state.effects) effect.life -= dt;
    this.state.effects = this.state.effects.filter(e => e.life > 0);
    for (const building of this.state.buildings) if (building.hp > 0 && building.progress === 1) this.updateBuilding(building, dt);
    for (const unit of this.state.units) if (unit.hp > 0) this.updateUnit(unit, dt);
    this.separateUnits();
    this.state.units = this.state.units.filter(u => u.hp > 0);
    const dead = this.state.buildings.filter(b => b.hp <= 0);
    if (dead.length) {
      for (const b of dead) for (const job of b.queue) if (job.type === 'tech') this.state.players[b.owner].research = this.state.players[b.owner].research.filter(t => t !== job.kind);
      this.state.buildings = this.state.buildings.filter(b => b.hp > 0); this.rebuildGrid();
    }
    this.state.fogTimer -= dt;
    if (this.state.fogTimer <= 0) { this.updateFog(); this.state.fogTimer = .35; }
    if (this.state.time >= this.state.ai.nextThink) { this.updateAI(); this.state.ai.nextThink = this.state.time + 3; }
    if (!this.buildings(1).some(b => b.kind === 'townCenter')) {
      this.state.status = 'defeat'; this.notify('Your town center has fallen. The borderlands are lost.', 'battle');
    } else if (!this.buildings(2).some(b => b.kind === 'townCenter' || b.kind === 'castle')) {
      this.state.status = 'victory'; this.notify('The rival strongholds have fallen. The borderlands are yours!', 'success');
    }
  }

  private move(unit: Unit, target: Point, dt: number, range = .65, footprint = 0): boolean {
    const distance = Math.hypot(Math.max(0, Math.abs(unit.x - target.x) - footprint), Math.max(0, Math.abs(unit.y - target.y) - footprint));
    if (distance <= range) { unit.path = []; return true; }
    unit.pathTimer -= dt;
    if (!unit.path.length && unit.pathTimer <= 0) {
      unit.path = findPath(this.state.size, this.blocked, unit, target, range, footprint);
      unit.pathTimer = 1.5;
    }
    if (!unit.path.length) return false;
    const next = unit.path[0];
    if (this.blocked[Math.floor(next.y) * this.state.size + Math.floor(next.x)]) { unit.path = []; unit.pathTimer = 0; return false; }
    const dx = next.x - unit.x, dy = next.y - unit.y, distanceToNext = Math.hypot(dx, dy);
    const speed = UNITS[unit.kind].speed * (unit.kind === 'villager' && this.state.players[unit.owner].techs.includes('wheelbarrow') ? 1.2 : 1);
    const step = speed * dt;
    unit.facing = dx - dy >= 0 ? 1 : -1;
    if (distanceToNext <= step) { unit.x = next.x; unit.y = next.y; unit.path.shift(); }
    else { unit.x += dx / distanceToNext * step; unit.y += dy / distanceToNext * step; }
    return false;
  }

  private enemyInRange(unit: Unit | Building, radius: number): Unit | Building | undefined {
    let nearest: Unit | Building | undefined, best = radius;
    for (const enemy of [...this.state.units, ...this.state.buildings]) {
      if (enemy.owner === unit.owner || enemy.hp <= 0) continue;
      const d = entityDistance(unit, enemy);
      if (d < best) { nearest = enemy; best = d; }
    }
    return nearest;
  }

  private updateUnit(unit: Unit, dt: number) {
    unit.cooldown = Math.max(0, unit.cooldown - dt);
    const def = UNITS[unit.kind];
    const order = unit.order;
    if (order.type === 'idle' || order.type === 'attackMove') {
      const enemy = unit.kind !== 'villager' ? this.enemyInRange(unit, unit.kind === 'scout' ? 5 : 6.5) : undefined;
      if (enemy) { this.fight(unit, enemy, dt); return; }
      if (order.type === 'idle') return;
    }
    if (order.type === 'move' || order.type === 'attackMove') {
      if (this.move(unit, order, dt)) this.setOrder(unit, { type: 'idle' });
      return;
    }
    if (!('target' in order)) return;
    const target = this.get(order.target);
    if (!target || !isAlive(target)) {
      if (order.type === 'gather') {
        const replacement = this.nearestResource(unit, unit.carryKind);
        if (replacement) this.setOrder(unit, { type: 'gather', target: replacement.id });
        else if (unit.carrying > 0) this.returnResources(unit, 0);
        else this.setOrder(unit, { type: 'idle' });
      } else if (order.type === 'return') this.returnResources(unit, order.resume);
      else this.setOrder(unit, { type: 'idle' });
      return;
    }
    if (order.type === 'attack' && target.entity !== 'resource') {
      if (unit.owner === 1 && !this.isVisible(target)) { this.setOrder(unit, { type: 'attackMove', x: target.x, y: target.y }); return; }
      this.fight(unit, target, dt); return;
    }
    if (order.type === 'build' && target.entity === 'building') {
      if (target.progress >= 1) { this.setOrder(unit, target.kind === 'farm' ? { type: 'gather', target: target.id } : { type: 'idle' }); return; }
      if (!this.move(unit, target, dt, 1.1, BUILDINGS[target.kind].size / 2)) return;
      const added = dt / BUILDINGS[target.kind].buildTime;
      target.progress = Math.min(1, target.progress + added); target.hp = Math.min(target.maxHp, target.hp + added * target.maxHp);
      unit.work += dt;
      if (target.progress === 1) {
        if (target.owner === 1) this.notify(`${BUILDINGS[target.kind].name} completed.`, 'success', target);
        this.state.effects.push({ kind: 'complete', x: target.x, y: target.y, life: 1.4, maxLife: 1.4 });
      }
      return;
    }
    if (order.type === 'return' && target.entity === 'building') {
      if (!this.move(unit, target, dt, 1, BUILDINGS[target.kind].size / 2)) return;
      const player = this.state.players[unit.owner];
      player.resources[unit.carryKind] += unit.carrying; player.gathered[unit.carryKind] += unit.carrying;
      unit.carrying = 0;
      const source = this.get(order.resume);
      if (source && isAlive(source) && (source.entity === 'resource' || source.entity === 'building' && source.kind === 'farm' && source.amount > 0)) this.setOrder(unit, { type: 'gather', target: source.id });
      else {
        const replacement = this.nearestResource(unit, unit.carryKind);
        this.setOrder(unit, replacement ? { type: 'gather', target: replacement.id } : { type: 'idle' });
      }
      return;
    }
    if (order.type === 'gather' && (target.entity === 'resource' || target.entity === 'building' && target.kind === 'farm')) {
      const kind = target.entity === 'resource' ? target.resource : 'food';
      if (unit.carrying > 0 && unit.carryKind !== kind) { this.returnResources(unit, target.id); return; }
      unit.carryKind = kind;
      const capacity = this.state.players[unit.owner].techs.includes('wheelbarrow') ? 20 : 10;
      if (unit.carrying >= capacity || target.amount <= 0) { this.returnResources(unit, target.id); return; }
      const half = target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0;
      if (!this.move(unit, target, dt, target.entity === 'resource' ? 1.45 : .7, half)) return;
      unit.work += dt;
      const amount = Math.min(target.amount, dt * (kind === 'stone' ? 1.15 : 1.6), capacity - unit.carrying);
      unit.carrying += amount; target.amount -= amount;
      if (target.amount <= 0) { target.amount = 0; this.rebuildGrid(); }
      return;
    }
    void def;
  }

  private nearestResource(unit: Unit, kind: Resource): ResourceNode | Building | undefined {
    const candidates: (ResourceNode | Building)[] = this.state.nodes.filter(n => n.resource === kind && n.amount > 0 && (unit.owner === 2 || this.isExplored(n)));
    if (kind === 'food') candidates.push(...this.buildings(unit.owner).filter(b => b.kind === 'farm' && b.progress === 1 && b.amount > 0));
    return candidates.sort((a, b) => entityDistance(unit, a) - entityDistance(unit, b))[0];
  }

  private returnResources(unit: Unit, resume: number) {
    const dropOff = this.buildings(unit.owner).filter(b => b.progress === 1 && (b.kind === 'townCenter' || b.kind === 'mill' && unit.carryKind === 'food' || b.kind === 'lumberCamp' && unit.carryKind === 'wood' || b.kind === 'miningCamp' && ['gold', 'stone'].includes(unit.carryKind))).sort((a, b) => entityDistance(unit, a) - entityDistance(unit, b))[0];
    if (dropOff) this.setOrder(unit, { type: 'return', target: dropOff.id, resume });
    else this.setOrder(unit, { type: 'idle' });
  }

  private fight(unit: Unit, target: Unit | Building, dt: number) {
    const def = UNITS[unit.kind], techs = this.state.players[unit.owner].techs;
    const range = def.range + (unit.kind === 'archer' && techs.includes('fletching') ? 1 : 0);
    if (entityDistance(unit, target) > range) {
      this.move(unit, target, dt, range, target.entity === 'building' ? BUILDINGS[target.kind].size / 2 : 0); return;
    }
    unit.path = [];
    unit.facing = target.x - unit.x - (target.y - unit.y) >= 0 ? 1 : -1;
    if (unit.cooldown > 0) return;
    let damage = def.attack + (unit.kind === 'archer' ? techs.includes('fletching') ? 2 : 0 : techs.includes('forging') ? 3 : 0);
    if (unit.kind === 'spearman' && target.entity === 'unit' && ['knight', 'scout'].includes(target.kind)) damage *= 3;
    if (unit.kind === 'ram' && target.entity === 'building') damage *= 6;
    if (target.entity === 'building' && unit.kind === 'archer') damage *= .35;
    this.damage(target, damage, unit);
    unit.cooldown = def.cooldown;
    this.state.effects.push({ kind: unit.kind === 'archer' ? 'arrow' : 'hit', x: unit.x, y: unit.y, tx: target.x, ty: target.y, life: .32, maxLife: .32, owner: unit.owner });
    if (target.entity === 'unit' && (target.order.type === 'idle' || target.kind === 'villager') && target.hp > 0) this.setOrder(target, { type: 'attack', target: unit.id });
  }

  private damage(target: Unit | Building, amount: number, attacker: Unit | Building) {
    const armor = target.entity === 'unit' ? UNITS[target.kind].armor : 2;
    target.hp -= Math.max(1, amount - armor);
    if (target.owner === 1 && this.state.time - target.lastHit > 15 && !this.state.events.some(e => e.type === 'battle' && this.state.time - e.time < 12)) this.notify('Your settlement is under attack!', 'battle', target);
    target.lastHit = this.state.time;
    if (target.hp <= 0) {
      this.state.players[attacker.owner].kills++; this.state.players[target.owner].lost++;
      this.state.effects.push({ kind: 'death', x: target.x, y: target.y, life: 1.1, maxLife: 1.1 });
      if (target.entity === 'building' && (target.owner === 1 || this.isVisible(target))) this.notify(`${target.owner === 2 ? 'Enemy ' : ''}${BUILDINGS[target.kind].name.toLowerCase()} destroyed.`, target.owner === 1 ? 'battle' : 'success', target);
    }
  }

  private updateBuilding(b: Building, dt: number) {
    b.cooldown = Math.max(0, b.cooldown - dt);
    if (['tower', 'castle', 'townCenter'].includes(b.kind) && b.cooldown <= 0) {
      const range = b.kind === 'castle' ? 9 : b.kind === 'tower' ? 8 : 6;
      const target = this.enemyInRange(b, range + (this.state.players[b.owner].techs.includes('fletching') ? 1 : 0));
      if (target) {
        this.damage(target, (b.kind === 'castle' ? 17 : 9) + (this.state.players[b.owner].techs.includes('fletching') ? 2 : 0), b);
        this.state.effects.push({ kind: 'arrow', x: b.x, y: b.y, tx: target.x, ty: target.y, life: .4, maxLife: .4, owner: b.owner });
        b.cooldown = b.kind === 'castle' ? 1 : 1.8;
      }
    }
    const job = b.queue[0];
    if (!job) return;
    if (job.type === 'unit' && this.population(b.owner) >= this.capacity(b.owner)) return;
    job.elapsed += dt;
    if (job.elapsed < job.duration) return;
    if (job.type === 'unit') {
      const spawn = this.openPoint({ x: b.x, y: b.y + BUILDINGS[b.kind].size / 2 + 1 });
      const u = this.addUnit(job.kind as UnitKind, b.owner, spawn.x, spawn.y);
      if (b.rally) this.setOrder(u, { type: 'move', ...b.rally });
      if (b.owner === 1) this.notify(`${UNITS[u.kind].name} ready.`, 'success', u);
    } else {
      const player = this.state.players[b.owner], tech = job.kind as Tech;
      player.techs.push(tech); player.research = player.research.filter(t => t !== tech);
      if (tech === 'feudal') player.age = 2;
      if (tech === 'castleAge') player.age = 3;
      if (b.owner === 1) this.notify(`${TECHS[tech].name} ${tech === 'feudal' || tech === 'castleAge' ? 'reached' : 'researched'}.`, 'success');
    }
    b.queue.shift();
  }

  private separateUnits() {
    const units = this.state.units;
    for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j];
      if (a.hp <= 0 || b.hp <= 0) continue;
      let dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (d >= .38) continue;
      if (d < .001) { dx = .01; dy = 0; d = .01; }
      const push = Math.min(.06, (.38 - d) / 2);
      for (const [u, direction] of [[a, 1], [b, -1]] as const) {
        const x = u.x + dx / d * push * direction, y = u.y + dy / d * push * direction;
        if (x > 0 && y > 0 && x < this.state.size && y < this.state.size && !this.blocked[Math.floor(y) * this.state.size + Math.floor(x)]) { u.x = x; u.y = y; }
      }
    }
  }

  updateFog() {
    const { fog, size } = this.state;
    for (let i = 0; i < fog.length; i++) if (fog[i] === 2) fog[i] = 1;
    for (const entity of [...this.units(1), ...this.buildings(1)]) {
      const radius = entity.entity === 'unit' ? entity.kind === 'scout' ? 11 : 7 : entity.kind === 'townCenter' ? 12 : entity.kind === 'castle' ? 11 : 7;
      for (let y = Math.max(0, Math.floor(entity.y - radius)); y <= Math.min(size - 1, entity.y + radius); y++) for (let x = Math.max(0, Math.floor(entity.x - radius)); x <= Math.min(size - 1, entity.x + radius); x++) {
        if (Math.hypot(x + .5 - entity.x, y + .5 - entity.y) < radius) fog[y * size + x] = 2;
      }
    }
  }

  private updateAI() {
    const player = this.state.players[2], villagers = this.units(2).filter(u => u.kind === 'villager');
    const foodShare = this.state.time < 90 ? .55 : .4;
    for (const [index, unit] of villagers.entries()) if (unit.order.type === 'idle') {
      const ratio = index / villagers.length;
      const resource: Resource = ratio < foodShare ? 'food' : ratio < .75 ? 'wood' : ratio < .9 ? 'gold' : 'stone';
      const node = this.nearestResource(unit, resource);
      if (node) this.setOrder(unit, { type: 'gather', target: node.id });
    }
    const buildings = this.buildings(2), town = buildings.find(b => b.kind === 'townCenter');
    if (!town) return;
    if (this.capacity(2) - this.reservedPopulation(2) < 3 && !buildings.some(b => b.progress < 1 && b.kind === 'house')) this.aiBuild('house', villagers);
    if (!town.queue.length && villagers.length < (this.state.difficulty === 'veteran' ? 22 : 16)) this.train(town.id, 'villager');
    if (this.state.time > 100 && player.age === 1 && !player.research.includes('feudal')) this.research(town.id, 'feudal');
    if (this.state.time > 360 && player.age === 2 && !player.research.includes('castleAge')) this.research(town.id, 'castleAge');
    if (player.age >= 2) {
      if (!buildings.some(b => b.kind === 'archery')) this.aiBuild('archery', villagers);
      else if (!buildings.some(b => b.kind === 'stable')) this.aiBuild('stable', villagers);
    }
    if (this.state.time > 30) for (const b of buildings) if (b.queue.length < 2 && b.progress === 1) {
      if (b.kind === 'barracks') this.train(b.id, 'spearman');
      if (b.kind === 'archery') this.train(b.id, 'archer');
      if (b.kind === 'stable') this.train(b.id, player.age >= 3 ? 'knight' : 'scout');
      if (b.kind === 'castle' && player.age >= 3 && this.units(2).filter(u => u.kind === 'ram').length < 2) this.train(b.id, 'ram');
    }
    if (this.state.time >= this.state.ai.nextRaid) {
      const soldiers = this.units(2).filter(u => u.kind !== 'villager');
      const target = this.buildings(1).find(b => b.kind === 'townCenter');
      if (target && soldiers.length >= 4) {
        const attacking = soldiers.slice(0, Math.max(4, soldiers.length - 2));
        for (const unit of attacking) this.setOrder(unit, { type: 'attackMove', x: target.x, y: target.y });
        this.state.ai.raids++;
        this.notify('Scouts report an enemy war party approaching the river.', 'warning', { x: 30, y: 28 });
      }
      this.state.ai.nextRaid = this.state.time + (this.state.difficulty === 'relaxed' ? 200 : this.state.difficulty === 'veteran' ? 75 : 125);
    }
  }

  private aiBuild(kind: BuildingKind, villagers: Unit[]) {
    if (!villagers.length || !this.canAfford(BUILDINGS[kind].cost, 2)) return;
    const half = BUILDINGS[kind].size / 2;
    for (let y = 34; y < 44; y += 3) for (let x = 36; x < 51; x += 3) {
      const cx = x + half, cy = y + half;
      if (!this.canPlace(kind, cx, cy, 2)) {
        const worker = villagers.find(v => v.order.type !== 'build') ?? villagers[0];
        this.place(kind, cx, cy, [worker.id], 2); return;
      }
    }
  }

  serialize(): string { return JSON.stringify(this.state); }

  static deserialize(json: string): Game {
    let state: GameState;
    try { state = JSON.parse(json); } catch { throw new Error('This saved game is not valid JSON.'); }
    const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
    const validPoint = (p: Point) => finite(p.x) && finite(p.y) && p.x >= 0 && p.y >= 0 && p.x < 60 && p.y < 60;
    const validStock = (p: unknown) => typeof p === 'object' && p !== null && ['food', 'wood', 'gold', 'stone'].every(k => finite((p as Record<string, unknown>)[k]) && (p as Record<string, number>)[k] >= 0);
    const fail = () => { throw new Error('This saved game is damaged or from an incompatible version.'); };
    if (!state || state.version !== 1 || state.size !== 60 || !finite(state.time) || state.time < 0 || !finite(state.seed) || !Number.isInteger(state.nextId) || !['relaxed', 'standard', 'veteran'].includes(state.difficulty) || !['playing', 'victory', 'defeat'].includes(state.status)) fail();
    if (!Array.isArray(state.terrain) || state.terrain.length !== 3600 || !state.terrain.every(n => [0, 1, 2, 3, 4].includes(n)) || !Array.isArray(state.fog) || state.fog.length !== 3600 || !state.fog.every(n => [0, 1, 2].includes(n))) fail();
    if (!Array.isArray(state.units) || state.units.length > 500 || !Array.isArray(state.buildings) || state.buildings.length > 500 || !Array.isArray(state.nodes) || state.nodes.length > 3600) fail();
    for (const owner of [1, 2] as Owner[]) {
      const p = state.players?.[owner];
      if (!p || !validStock(p.resources) || !validStock(p.gathered) || ![1, 2, 3].includes(p.age) || !Array.isArray(p.techs) || !p.techs.every(t => t in TECHS) || !Array.isArray(p.research) || !p.research.every(t => t in TECHS)) fail();
    }
    const ids = new Set<number>();
    for (const e of [...state.units, ...state.buildings, ...state.nodes]) {
      if (!e || !validPoint(e) || !Number.isInteger(e.id) || ids.has(e.id)) fail();
      ids.add(e.id);
      if (e.entity === 'resource') {
        if (!['tree', 'berries', 'gold', 'stone'].includes(e.kind) || !['food', 'wood', 'gold', 'stone'].includes(e.resource) || !finite(e.amount) || e.amount < 0 || !finite(e.variant)) fail();
      } else {
        if (![1, 2].includes(e.owner) || !finite(e.hp) || !finite(e.maxHp) || e.maxHp <= 0 || !finite(e.cooldown) || !finite(e.lastHit)) fail();
        if (e.entity === 'building') {
          if (!(e.kind in BUILDINGS) || !finite(e.progress) || e.progress < 0 || e.progress > 1 || !finite(e.amount) || !Array.isArray(e.queue) || e.queue.length > 5 || e.rally !== null && !validPoint(e.rally)) fail();
          for (const q of e.queue) if (!q || !(q.type === 'unit' ? q.kind in UNITS : q.type === 'tech' && q.kind in TECHS) || !finite(q.elapsed) || !finite(q.duration) || q.duration <= 0 || q.elapsed < 0) fail();
        } else if (e.entity === 'unit') {
          if (!(e.kind in UNITS) || !e.order || !['idle', 'move', 'attackMove', 'gather', 'build', 'attack', 'return'].includes(e.order.type) || !Array.isArray(e.path) || e.path.length > 3600 || !e.path.every(validPoint) || !finite(e.pathTimer) || !finite(e.carrying) || !['food', 'wood', 'gold', 'stone'].includes(e.carryKind) || !finite(e.work) || !finite(e.facing)) fail();
          if ((e.order.type === 'move' || e.order.type === 'attackMove') && !validPoint(e.order)) fail();
          if ('target' in e.order && !Number.isInteger(e.order.target)) fail();
        } else fail();
      }
    }
    if (!state.ai || !finite(state.ai.nextThink) || !finite(state.ai.nextRaid) || !finite(state.ai.raids) || !finite(state.fogTimer) || !Number.isInteger(state.eventId)) fail();
    if (!Array.isArray(state.events) || !state.events.every(e => e && typeof e.text === 'string' && finite(e.time) && Number.isInteger(e.id))) fail();
    const game = new Game(state.seed, state.difficulty);
    game.state = state; game.state.effects = []; game.rebuildGrid(); game.updateFog();
    return game;
  }
}
