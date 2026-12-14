import { unitCharge } from './naval-fire';
import { SCENARIOS, GAME_MODES } from './scenarios';
import { BUILDINGS, CIVILIZATIONS, DEFAULT_OPTIONS, NODE_NAMES, TECHS, UNITS } from './data';
import { adjustedCost, canCarryKind, canGarrisonKind, garrisonCapacity, unitHasProducer, grantFreeTechnologies, isShip, isLandCarrier, refreshStats, upgradedUnit } from './rules';
import { validTowerUnload } from './siege-tower';
import { TREASON_SECONDS } from './intelligence';
import { LEGACY_LAND_TECH_COSTS, LEGACY_LAND_UNIT_COSTS } from './legacy-costs';
import type { Cost, GameState, Order, Owner, Point, Resource, Tech, UnitKind } from './types';

/** Saves are untrusted input; validate before exposing anything to the simulation. */
export function readSave(json: string): GameState {
  if (json.length > 5_000_000) throw new Error('This saved game is too large.');
  let raw: any;
  try { raw = JSON.parse(json); } catch { throw new Error('This saved game is not valid JSON.'); }
  const fail = (): never => { throw new Error('This saved game is damaged or from an incompatible version.'); };
  const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  const own = (dictionary: object, key: unknown) => typeof key === 'string' && Object.hasOwn(dictionary, key);
  if (!raw || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(raw.version) || ![60, 96].includes(raw.size)) fail();
  const legacyNaval = raw.version <= 5;
  const legacyLand = raw.version <= 6;
  const legacyBuildings = raw.version <= 7;
  if (!Array.isArray(raw.units) || raw.units.length > 1000 || !Array.isArray(raw.buildings) || raw.buildings.length > 5000 || !Array.isArray(raw.nodes) || raw.nodes.length > raw.size ** 2) fail();
  if (raw.version === 1) {
    raw.version = 2; raw.options = { ...DEFAULT_OPTIONS, start: 'settlement', map: 'rivers', victory: 'strongholds' };
    raw.market = { food: 100, wood: 100, stone: 130 }; raw.victoryTimers = { 1: { wonder: 0, relic: 0 }, 2: { wonder: 0, relic: 0 } };
    for (const o of [1, 2]) if (raw.players?.[o]) { raw.players[o].civilization = o === 1 ? 'britons' : 'franks'; raw.players[o].resigned = false; if (raw.players[o].age >= 2 && !raw.players[o].techs?.includes('feudal')) raw.players[o].techs?.push('feudal'); }
    for (const u of raw.units) if (u) Object.assign(u, { orders: [], stance: 'aggressive', formation: 'line', anchor: { x: u.x, y: u.y }, garrisonedIn: null, faith: 100, relicId: null, packed: false });
    for (const b of raw.buildings) if (b) Object.assign(b, { garrison: [], relics: [], gateOpen: false, gateLocked: false, autoReseed: true, rallyTarget: null });
  }
  if (raw.version === 2) { raw.version = 3; for (const u of raw.units) if (u) u.cargo = []; }
  if (raw.version === 3) { raw.version = 4; for (const b of raw.buildings) if (b) b.attackTarget = null; }
  if (raw.version === 4) { raw.version = 5; if (raw.options) { raw.options.mode = 'randomMap'; raw.options.scenario = null; } raw.scenario = null; }
  if (raw.version === 5) raw.version = 6;
  if (raw.version === 6) raw.version = 7;
  if (raw.version === 7) raw.version = 8;
  if (raw.version === 8) {
    raw.version = 9; raw.projectiles = []; raw.randomState = (raw.seed ^ 0x9e3779b9) >>> 0;
    for (const u of raw.units) if (u) u.attackWindup = null;
  }
  if (raw.version === 9) {
    raw.version = 10;
    if (!Array.isArray(raw.projectiles)) fail();
    // Already launched shots keep their original endpoint behavior and damage.
    for (const shot of raw.projectiles) { if (!shot || typeof shot !== 'object') fail(); shot.hitIds = null; }
  }
  // Old saves contain no observation history. Loading observes only the
  // currently visible sites; explored terrain cannot reveal hidden buildings.
  if (raw.version === 10) { raw.version = 11; raw.rememberedBuildings = []; }
  if (raw.version === 11) {
    raw.version = 12; raw.opponentView = { fog: Array<number>(raw.size * raw.size).fill(0), buildings: [] };
    if (raw.ai && typeof raw.ai === 'object') raw.ai.scout = null;
  }
  const state = raw as GameState, size = state.size;
  delete state.observedIntelligence;
  delete state.observedVictoryDuration;
  delete state.observedRelicGoldRate;
  const point = (p: Point) => p && finite(p.x) && finite(p.y) && p.x >= 0 && p.y >= 0 && p.x < size && p.y < size;
  const stock = (p: any) => p && ['food', 'wood', 'gold', 'stone'].every(k => finite(p[k]) && p[k] >= 0);
  const paidCost = (c: unknown) => c === undefined || !!c && typeof c === 'object' && !Array.isArray(c) && Object.entries(c).every(([k, v]) => ['food', 'wood', 'gold', 'stone'].includes(k) && finite(v) && v >= 0);
  const integer = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
  const order = (o: Order): boolean => {
    if (!o || typeof o !== 'object') return false;
    if (o.type === 'idle' || o.type === 'pack' || o.type === 'unpack') return true;
    if (o.type === 'move' || o.type === 'attackMove' || o.type === 'attackGround') return !!point(o);
    if (o.type === 'patrol') return !!point(o) && !!point(o.origin) && typeof o.returning === 'boolean';
    if (o.type === 'unload') return !!point(o) && !!point(o.land) && (o.unitId === undefined || Number.isSafeInteger(o.unitId) && o.unitId > 0);
    if (o.type === 'trade') return integer(o.home) && integer(o.partner) && o.home !== o.partner && typeof o.returning === 'boolean' && finite(o.loaded) && o.loaded >= 0 && o.loaded <= 1000;
    if (o.type === 'attack' || o.type === 'convert' || o.type === 'gather' || o.type === 'relic') return integer(o.target) && (o.lastSeen === undefined || !!point(o.lastSeen));
    if (!['board', 'gather', 'build', 'attack', 'repair', 'garrison', 'heal', 'convert', 'relic', 'follow', 'guard', 'return'].includes(o.type)) return false;
    return 'target' in o && integer(o.target) && (o.type !== 'return' || integer(o.resume));
  };
  if (!finite(state.time) || state.time < 0 || !finite(state.seed) || !integer(state.nextId) || !['relaxed', 'standard', 'veteran'].includes(state.difficulty) || !['playing', 'victory', 'defeat'].includes(state.status)) fail();
  if (!Array.isArray(state.terrain) || state.terrain.length !== size * size || !state.terrain.every(n => [0,1,2,3,4].includes(n)) || !Array.isArray(state.fog) || state.fog.length !== size * size || !state.fog.every(n => [0,1,2].includes(n))) fail();
  if (!state.opponentView || !Array.isArray(state.opponentView.fog) || state.opponentView.fog.length !== size * size || !state.opponentView.fog.every(n => [0,1,2].includes(n))) fail();
  for (const owner of [1, 2] as Owner[]) {
    const memories = owner === 1 ? state.rememberedBuildings : state.opponentView.buildings;
    if (!Array.isArray(memories) || memories.length > 10000) fail();
    const memoryIds = new Set<number>();
    for (const m of memories) {
      if (!m || m.entity !== 'memory' || !integer(m.id) || m.id >= state.nextId || memoryIds.has(m.id) || !point(m) || !own(BUILDINGS, m.kind) || m.owner !== (owner === 1 ? 2 : 1) || !finite(m.progress) || m.progress < 0 || m.progress > 1 || typeof m.gateOpen !== 'boolean' || !own(CIVILIZATIONS, m.civilization) || ![1,2,3,4].includes(m.age) || ![0,1,2].includes(m.level) || ![0,1,2,3,4].includes(m.shape)) fail();
      memoryIds.add(m.id);
    }
  }
  const options = state.options;
  if (options?.mode === 'suddenDeath' && (options.start !== 'standard' || options.victory !== 'conquest')) fail();
  if (!options || !own(GAME_MODES,options.mode) || options.mode === 'campaign' && !own(SCENARIOS,options.scenario) || options.mode !== 'campaign' && options.scenario !== null || !['standard', 'settlement'].includes(options.start) || !['arabia', 'blackForest', 'rivers', 'islands', 'coastal', 'nomad'].includes(options.map) || options.map === 'nomad' && (options.mode !== 'randomMap' || options.start !== 'standard' || options.victory === 'strongholds') || !own(CIVILIZATIONS, options.civilization) || !own(CIVILIZATIONS, options.enemyCivilization) || ![25, 50, 75, 100, 125, 150, 175, 200].includes(options.populationLimit) || !['conquest', 'standard', 'strongholds'].includes(options.victory)) fail();
  const scenario = state.scenario;
  if (options.mode === 'campaign') { if (!scenario || scenario.id !== options.scenario || !integer(scenario.heroId) || !Array.isArray(scenario.targets) || scenario.targets.length < 1 || scenario.targets.length > 3 || !scenario.targets.every(integer) || !Array.isArray(scenario.flags) || scenario.flags.some(f => f !== 'ambush') || !finite(scenario.nextWave) || scenario.nextWave < 0 || !integer(scenario.waves)) fail(); } else if (scenario !== null) fail();
  if (!state.market || !['food','wood','stone'].every(k => finite((state.market as any)[k]) && (state.market as any)[k] >= 20 && (state.market as any)[k] <= 999)) fail();
  for (const owner of [1,2] as Owner[]) {
    const p = state.players?.[owner], timer = state.victoryTimers?.[owner];
    if (!p || !stock(p.resources) || !stock(p.gathered) || ![1,2,3,4].includes(p.age) || !own(CIVILIZATIONS, p.civilization) || typeof p.resigned !== 'boolean' || !finite(p.kills) || !finite(p.lost) || !Array.isArray(p.techs) || !p.techs.every(t => own(TECHS, t)) || new Set(p.techs).size !== p.techs.length || !Array.isArray(p.research) || !p.research.every(t => own(TECHS, t))) fail();
    if (!timer || !finite(timer.wonder) || timer.wonder < 0 || !finite(timer.relic) || timer.relic < 0) fail();
    if (p.treasonUntil !== undefined && (!finite(p.treasonUntil) || p.treasonUntil < 0 || p.treasonUntil > state.time + TREASON_SECONDS + .001)) fail();
    if (p.nomadsHousing !== undefined && (!Number.isInteger(p.nomadsHousing) || p.nomadsHousing < 0 || p.nomadsHousing > options.populationLimit || p.nomadsHousing % 5 !== 0 || !p.techs.includes('nomads'))) fail();
    // Earlier saves did not record first-town history. Preserve their old behavior
    // without awarding a retrospective Horse or guessing whether a town was lost.
    if (options.map === 'nomad' && p.nomadOpening === undefined) p.nomadOpening = { settled: true, horsePending: null };
    const opening = p.nomadOpening;
    if (opening !== undefined && (options.map !== 'nomad' || !opening || Array.isArray(opening) || typeof opening.settled !== 'boolean' || opening.horsePending !== null && (!opening.settled || p.civilization !== 'huns' || !point(opening.horsePending)))) fail();
  }
  const ids = new Set<number>();
  for (const e of [...state.units, ...state.buildings, ...state.nodes]) {
    if (!e || !point(e) || !integer(e.id) || ids.has(e.id)) fail(); ids.add(e.id);
    if (e.entity === 'resource') {
      if (!own(NODE_NAMES, e.kind) || !['food','wood','gold','stone'].includes(e.resource) || !finite(e.amount) || e.amount < 0 || !finite(e.variant) || e.hp !== undefined && !finite(e.hp) || e.owner !== undefined && ![0,1,2].includes(e.owner) || e.destination && !point(e.destination) || e.target != null && !integer(e.target) || e.cooldown !== undefined && !finite(e.cooldown)) fail();
      if (e.deer !== undefined && (e.kind !== 'deer' || !e.deer || !point(e.deer.home) || !['idle','flee','return'].includes(e.deer.mode) || !finite(e.deer.rest) || e.deer.rest < 0 || e.deer.rest > 10 || !finite(e.deer.retry) || e.deer.retry < 0 || e.deer.retry > 1 || !Array.isArray(e.deer.path) || e.deer.path.length > size * size || !e.deer.path.every(point))) fail();
      if (e.animalRoute !== undefined && (!['sheep','boar'].includes(e.kind) || !e.animalRoute || !point(e.animalRoute.goal) || !finite(e.animalRoute.retry) || e.animalRoute.retry < 0 || e.animalRoute.retry > 1 || !Array.isArray(e.animalRoute.path) || e.animalRoute.path.length > size * size || !e.animalRoute.path.every(point))) fail();
      if (e.herdQueue !== undefined && (e.kind !== 'sheep' || !Array.isArray(e.herdQueue) || e.herdQueue.length > 100 || !e.herdQueue.every(point))) fail();
      if (e.sheepMotion !== undefined && (e.kind !== 'sheep' || !e.sheepMotion || !finite(e.sheepMotion.facing) || Math.abs(e.sheepMotion.facing) > Math.PI || typeof e.sheepMotion.moving !== 'boolean')) fail();
    } else {
      delete e.observedCombat; // Multiplayer display metadata is not an offline saved stat override.
      if (![1,2].includes(e.owner) || !finite(e.hp) || !finite(e.maxHp) || e.maxHp <= 0 || !finite(e.cooldown) || !finite(e.lastHit)) fail();
      if (e.entity === 'building') {
        if (!paidCost(e.paidCost)) fail();
        if (e.bellRinging !== undefined && (e.kind !== 'townCenter' || typeof e.bellRinging !== 'boolean')) fail();
        if (!own(BUILDINGS, e.kind) || !finite(e.progress) || e.progress < 0 || e.progress > 1 || !finite(e.amount) || e.amount < 0 || !Array.isArray(e.queue) || e.queue.length > 15 || e.rally !== null && !point(e.rally) || !Array.isArray(e.garrison) || !e.garrison.every(integer) || !Array.isArray(e.relics) || !e.relics.every(integer) || typeof e.gateOpen !== 'boolean' || typeof e.gateLocked !== 'boolean' || typeof e.autoReseed !== 'boolean' || e.rallyTarget !== null && !integer(e.rallyTarget) || e.attackTarget !== null && !integer(e.attackTarget)) fail();
        for (const q of e.queue) if (!q || !(q.type === 'unit' ? own(UNITS,q.kind) : q.type === 'tech' && own(TECHS,q.kind)) || !finite(q.elapsed) || !finite(q.duration) || q.duration <= 0 || q.elapsed < 0 || !paidCost(q.paidCost)) fail();
      } else if (e.entity === 'unit') {
        // Additive version-12 field: older saves have no Jaguar stacks.
        if (e.militaryKills === undefined) e.militaryKills = 0;
        const charge = unitCharge(e.kind, state.players[e.owner]);
        if (charge && e.charge === undefined) e.charge = charge.maximum;
        if (e.charge !== undefined && (!charge || !finite(e.charge) || e.charge < 0 || e.charge > charge.maximum)) fail();
        if (e.autoCombat !== undefined && typeof e.autoCombat !== 'boolean') fail();
        if (!Number.isInteger(e.militaryKills) || e.militaryKills < 0 || e.militaryKills > 4 || e.militaryKills > 0 && !['jaguarWarrior', 'eliteJaguarWarrior'].includes(e.kind)) fail();
        if (!own(UNITS, e.kind) || !order(e.order) || !Array.isArray(e.orders) || e.orders.length > 100 || !e.orders.every(order) || !Array.isArray(e.path) || e.path.length > size * size || !e.path.every(point) || !finite(e.pathTimer) || !finite(e.carrying) || e.carrying < 0 || !['food','wood','gold','stone'].includes(e.carryKind) || !finite(e.work) || !finite(e.facing) || !['aggressive','defensive','standGround','noAttack'].includes(e.stance) || !['line','box','spread','flank'].includes(e.formation) || !point(e.anchor) || e.garrisonedIn !== null && !integer(e.garrisonedIn) || !finite(e.faith) || e.faith < 0 || e.faith > 100 || e.relicId !== null && !integer(e.relicId) || typeof e.packed !== 'boolean' || !Array.isArray(e.cargo) || e.cargo.length > 20 || !e.cargo.every(integer)) fail();
        const shelter = e.shelter;
        if (shelter !== undefined && (!shelter || e.kind !== 'villager' || !integer(shelter.bell) || !integer(shelter.target) || shelter.bell <= 0 || shelter.target <= 0 || shelter.bell >= state.nextId || shelter.target >= state.nextId || typeof shelter.returning !== 'boolean' || !point(shelter.anchor) || !order(shelter.order) || !Array.isArray(shelter.orders) || shelter.orders.length > 100 || !shelter.orders.every(order) || (e.garrisonedIn !== null ? e.garrisonedIn !== shelter.target : e.order.type !== 'garrison' || e.order.target !== shelter.target))) fail();
        const windup = e.attackWindup;
        if (windup !== null && (!windup || !point(windup.point) || !finite(windup.elapsed) || windup.elapsed < 0 || windup.elapsed > 60 || windup.target !== null && (!integer(windup.target) || windup.target >= state.nextId))) fail();
      } else fail();
    }
  }
  if (!integer(state.randomState) || state.randomState > 0xffffffff || !Array.isArray(state.projectiles) || state.projectiles.length > 10000) fail();
  for (const shot of state.projectiles) {
    if (!shot || !integer(shot.id) || ids.has(shot.id) || ![1, 2].includes(shot.owner) || !integer(shot.sourceId) || shot.sourceId >= state.nextId || shot.target !== null && (!integer(shot.target) || shot.target >= state.nextId) || !point(shot)) fail();
    if (![shot.tx, shot.ty].every(n => finite(n) && n >= -size && n <= size * 2) || !finite(shot.duration) || shot.duration <= 0 || shot.duration > 60 || !finite(shot.elapsed) || shot.elapsed < 0 || shot.elapsed > shot.duration) fail();
    if (!shot.attacks || typeof shot.attacks !== 'object' || Array.isArray(shot.attacks) || !Object.keys(shot.attacks).length || Object.keys(shot.attacks).length > 64 || !Object.entries(shot.attacks).every(([k, v]) => /^(0|[1-9]\d{0,2})$/.test(k) && Number(k) <= 255 && finite(v) && Math.abs(v) <= 100000)) fail();
    if (!finite(shot.radius) || shot.radius < 0 || shot.radius > 5 || !finite(shot.blastRadius) || shot.blastRadius < 0 || shot.blastRadius > 10 || ![.25, .5, 1].includes(shot.splashScale) || !integer(shot.volley) || shot.volley < 1 || shot.volley > 20 || typeof shot.ground !== 'boolean' || typeof shot.splashAllies !== 'boolean' || shot.cutsTrees !== undefined && !['single', 'area'].includes(shot.cutsTrees) || !['arrow', 'bolt', 'axe', 'stone', 'cannon', 'bullet', 'fire'].includes(shot.visual) || !finite(shot.arc) || Math.abs(shot.arc) > 1) fail();
    if (shot.hitIds !== null && (!Array.isArray(shot.hitIds) || shot.hitIds.length > 10000 || new Set(shot.hitIds).size !== shot.hitIds.length || !shot.hitIds.every(id => integer(id) && id < state.nextId && id !== shot.id && id !== shot.sourceId))) fail();
    ids.add(shot.id);
  }
  if (state.nextId <= Math.max(0,...ids)) fail();
  if(scenario){
    const hero=state.units.find(u=>u.id===scenario.heroId);
    if(scenario.heroId>=state.nextId||hero&&hero.kind!=='commander'||state.status==='playing'&&(!hero||hero.owner!==1)||scenario.targets.length!==(scenario.id==='orleansSiege'?3:1)||new Set(scenario.targets).size!==scenario.targets.length||scenario.targets.some(id=>id>=state.nextId)||new Set(scenario.flags).size!==scenario.flags.length)fail();
    for(const id of scenario.targets){const target=state.buildings.find(b=>b.id===id);if(target&&(target.kind!==(scenario.id==='orleansSiege'?'tower':'townCenter')||target.owner!==(scenario.id==='orleansSiege'?2:1)))fail();}
  }
  const storedRelics = new Set<number>(), garrisoned = new Set<number>();
  const checkRelic = (id: number) => { if (storedRelics.has(id) || !state.nodes.some(n => n.id === id && n.kind === 'relic' && n.amount === 0)) fail(); storedRelics.add(id); };
  for (const b of state.buildings) {
    for (const id of b.relics) checkRelic(id);
    if (b.garrison.length > garrisonCapacity(b.kind, state.players[b.owner]) || b.garrison.length && b.progress < 1) fail();
    for (const id of b.garrison) { if (garrisoned.has(id) || !state.units.some(u => u.id === id && u.garrisonedIn === b.id && u.owner === b.owner && (canGarrisonKind(u.kind, b.kind) || unitHasProducer(u.kind, b.kind)))) fail(); garrisoned.add(id); }
  }
  for (const carrier of state.units) {
    // Converted transports can retain more passengers than their new owner's
    // technology allows boarding. The absolute 20-unit limit is checked above.
    const landCarrier = isLandCarrier(carrier.kind);
    if (carrier.cargo.length && carrier.kind !== 'transportShip' && !landCarrier || carrier.garrisonedIn && carrier.cargo.length || landCarrier && carrier.cargo.length > (UNITS[carrier.kind].cargo ?? 0)) fail();
    for (const id of carrier.cargo) { if (garrisoned.has(id) || !state.units.some(u => u.id === id && u.id !== carrier.id && u.garrisonedIn === carrier.id && u.owner === carrier.owner && canCarryKind(u.kind,carrier.kind))) fail(); garrisoned.add(id); }
    if (carrier.kind === 'siegeTower' && [carrier.order,...carrier.orders].some(o => o.type === 'unload' && !validTowerUnload(o))) fail();
    if (carrier.kind !== 'transportShip' && [carrier.order,...carrier.orders].some(o => o.type === 'unload' && o.unitId !== undefined)) fail();
  }
  for (const u of state.units) { if (u.relicId) checkRelic(u.relicId); if (u.garrisonedIn && !garrisoned.has(u.id)) fail(); }
  if (!state.ai || !finite(state.ai.nextThink) || !finite(state.ai.nextRaid) || !finite(state.ai.raids) || state.ai.scout !== null && (!integer(state.ai.scout) || state.ai.scout >= state.nextId) || !finite(state.fogTimer) || !integer(state.eventId)) fail();
  const alarms = state.ai.shelterUntil;
  if (alarms !== undefined && (!alarms || typeof alarms !== 'object' || Array.isArray(alarms) || Object.keys(alarms).length > 512 || !Object.entries(alarms).every(([id, until]) => /^[1-9]\d*$/.test(id) && integer(Number(id)) && Number(id) < state.nextId && finite(until) && until >= 0))) fail();
  if (!Array.isArray(state.events) || state.events.length > 100 || !state.events.every(e => e && typeof e.text === 'string' && finite(e.time) && integer(e.id) && (e.owner === undefined || [1, 2].includes(e.owner)) && ['info','success','warning','battle'].includes(e.type))) fail();
  if (legacyBuildings) {
    for (const b of state.buildings) if (b.progress < 1 && !b.paidCost) {
      const p = state.players[b.owner]; b.paidCost = adjustedCost('building', b.kind, p);
      if (legacyLand && p.civilization === 'franks' && b.kind === 'castle') b.paidCost.stone = 487;
      if (b.kind === 'tower') b.paidCost.wood = 50;
      if (b.kind === 'palisade') b.paidCost.wood = 2;
    }
  }
  if (legacyLand) {
    // Refund the price from the old rules, not the newly adopted DE price.
    const oldTechCosts: Partial<Record<Tech, Cost>> = {
      warGalley: { food: 230, gold: 100 }, galleon: { food: 400, wood: 315 },
      heavyDemolitionShip: { wood: 200, gold: 300 }, careening: { food: 250, gold: 150 },
      dryDock: { food: 600, gold: 400 },
    };
    for (const b of state.buildings) for (const q of b.queue) if (!q.paidCost) {
      const p = state.players[b.owner];
      const previousCost = q.type === 'tech' ? (legacyNaval ? oldTechCosts[q.kind as Tech] : undefined) ?? LEGACY_LAND_TECH_COSTS[q.kind as Tech] : LEGACY_LAND_UNIT_COSTS[q.kind as UnitKind];
      q.paidCost = previousCost ? { ...previousCost } : adjustedCost(q.type, q.kind, p);
      if (legacyNaval && q.type === 'unit' && ['demolitionShip','heavyDemolitionShip'].includes(q.kind)) q.paidCost = { wood: p.techs.includes('shipwright') ? 56 : 70, gold: 50 };
    }
    // Its range bonus is now part of the base unit. Do not charge for a no-op.
    for (const b of state.buildings) b.queue = b.queue.filter(q => {
      if (q.type !== 'tech' || q.kind !== 'beardedAxe') return true;
      for (const [resource, amount] of Object.entries(q.paidCost!)) state.players[b.owner].resources[resource as Resource] += amount;
      return false;
    });
    for (const owner of [1,2] as Owner[]) {
      const p = state.players[owner];
      const inherited: Tech[] = legacyNaval && p.techs.includes('fastFireShip') ? ['warGalley','galleon'] : [];
      if (legacyNaval && p.techs.includes('heavyDemolitionShip')) inherited.push('demolitionShip');
      for (const t of inherited) if (!p.techs.includes(t)) p.techs.push(t);
      grantFreeTechnologies(p);
      for (const u of state.units) if (u.owner === owner && (!isShip(u.kind) || legacyNaval) && u.hp > 0) {
        u.kind = upgradedUnit(u.kind, p); refreshStats(u, p);
      }
    }
  }
  // Preserve damage (and proportional foundation HP) when adopting age variants.
  // Dead buildings remain dead; a second load of a schema-8 save changes nothing.
  if (legacyBuildings) for (const b of state.buildings) if (b.hp > 0) refreshStats(b, state.players[b.owner]);
  // Reconstruct the global research reservation list from the validated queues.
  for (const o of [1,2] as Owner[]) state.players[o].research = state.buildings.filter(b => b.owner === o).flatMap(b => b.queue.filter(q => q.type === 'tech').map(q => q.kind as Tech));
  return state;
}
