import { BUILDINGS, TECHS, UNITS } from './data';
import { stopHerd } from './animal-movement';
import { isLandCarrier } from './rules';
import type { Game } from './engine';
import type { BuildingKind, Formation, Owner, Point, Resource, Stance, Tech, UnitKind } from './types';

export type CommandMode = 'garrison' | 'patrol' | 'guard' | 'follow' | 'unload' | 'attackGround';
export type GameCommand =
  | { type: 'command'; ids: number[]; point: Point; target?: number; attackMove?: boolean; queued?: boolean; mode?: CommandMode }
  | { type: 'place'; kind: BuildingKind; point: Point; ids: number[]; queued?: boolean }
  | { type: 'wall'; kind: 'wall' | 'palisade'; from: Point; to: Point; ids: number[]; queued?: boolean }
  | { type: 'train'; id: number; kind: UnitKind }
  | { type: 'research'; id: number; kind: Tech }
  | { type: 'cancel'; id: number; index: number }
  | { type: 'stance'; ids: number[]; stance: Stance }
  | { type: 'formation'; ids: number[]; formation: Formation }
  | { type: 'stop' | 'pack' | 'unpack' | 'delete'; ids: number[] }
  | { type: 'ungarrison'; id: number; unitId?: number }
  | { type: 'unloadUnit'; id: number; unitId: number; point: Point; queued?: boolean }
  | { type: 'gate' | 'reseed' | 'treason' | 'townBell'; id: number }
  | { type: 'trade'; resource: 'food' | 'wood' | 'stone'; buy: boolean }
  | { type: 'tribute'; resource: Resource; amount: 100 | 500 }
  | { type: 'resign' };

/** Network inputs are intent only. The authenticated seat supplies the actor. */
export function validCommand(value: unknown, size: number): value is GameCommand {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const c = value as Record<string, any>, id = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0;
  const point = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v) && [v.x, v.y].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < size);
  const ids = (v: unknown) => Array.isArray(v) && v.length > 0 && v.length <= 200 && v.every(id) && new Set(v).size === v.length;
  const optionalBoolean = (v: unknown) => v === undefined || typeof v === 'boolean';
  switch (c.type) {
    case 'command': return ids(c.ids) && point(c.point) && (c.target === undefined || id(c.target)) && optionalBoolean(c.attackMove) && optionalBoolean(c.queued) && (c.mode === undefined || ['garrison', 'patrol', 'guard', 'follow', 'unload', 'attackGround'].includes(c.mode));
    case 'place': return typeof c.kind === 'string' && Object.hasOwn(BUILDINGS, c.kind) && point(c.point) && ids(c.ids) && optionalBoolean(c.queued);
    case 'wall': return ['wall', 'palisade'].includes(c.kind) && point(c.from) && point(c.to) && ids(c.ids) && optionalBoolean(c.queued);
    case 'train': return id(c.id) && typeof c.kind === 'string' && Object.hasOwn(UNITS, c.kind);
    case 'research': return id(c.id) && typeof c.kind === 'string' && Object.hasOwn(TECHS, c.kind);
    case 'cancel': return id(c.id) && Number.isInteger(c.index) && c.index >= 0 && c.index < 15;
    case 'stance': return ids(c.ids) && ['aggressive', 'defensive', 'standGround', 'noAttack'].includes(c.stance);
    case 'formation': return ids(c.ids) && ['line', 'box', 'spread', 'flank'].includes(c.formation);
    case 'stop': case 'pack': case 'unpack': case 'delete': return ids(c.ids);
    case 'ungarrison': return id(c.id) && (c.unitId === undefined || id(c.unitId));
    case 'unloadUnit': return id(c.id) && id(c.unitId) && point(c.point) && optionalBoolean(c.queued);
    case 'gate': case 'reseed': case 'treason': case 'townBell': return id(c.id);
    case 'trade': return ['food', 'wood', 'stone'].includes(c.resource) && typeof c.buy === 'boolean';
    case 'tribute': return ['food', 'wood', 'gold', 'stone'].includes(c.resource) && [100,500].includes(c.amount);
    case 'resign': return true;
    default: return false;
  }
}

export function applyCommand(game: Game, actor: Owner, value: unknown): string | null {
  if (actor !== 1 && actor !== 2 || !validCommand(value, game.state.size)) return 'Invalid command.';
  if (game.state.status !== 'playing') return 'The battle has ended.';
  const c = value;
  let ids: number[];
  // Select the ownership fields by command type, never by extra caller-supplied keys.
  switch (c.type) {
    case 'command': case 'place': case 'wall': case 'stance': case 'formation': case 'stop': case 'pack': case 'unpack': case 'delete': ids = c.ids; break;
    case 'train': case 'research': case 'cancel': case 'ungarrison': case 'unloadUnit': case 'gate': case 'reseed': case 'treason': case 'townBell': ids = [c.id]; break;
    default: ids = [];
  }
  // Reject the whole command before any mutation, including refunds or grouped orders.
  if (ids.some(id => { const e = game.get(id); return !e || e.owner !== actor || (e.entity === 'resource' ? e.kind !== 'sheep' || !(e.hp! > 0) || e.amount <= 0 : e.hp <= 0); })) return 'You can only command your own living units and buildings.';
  switch (c.type) {
    case 'townBell': return game.townBell(c.id, actor);
    case 'command': game.command(c.ids, c.point, c.target, c.attackMove, c.queued, c.mode, actor); return null;
    case 'place': { const result = game.place(c.kind, c.point.x, c.point.y, c.ids, actor, c.queued); return typeof result === 'string' ? result : null; }
    case 'wall': return game.placeWall(c.kind, c.from, c.to, c.ids, c.queued, actor);
    case 'train': return game.train(c.id, c.kind);
    case 'research': return game.research(c.id, c.kind);
    case 'cancel': return game.cancelProduction(c.id, c.index, actor) ? null : 'That production item is no longer queued.';
    case 'stance': game.setStance(c.ids, c.stance, actor); return null;
    case 'formation': game.setFormation(c.ids, c.formation, actor); return null;
    case 'stop': case 'pack': case 'unpack':
      for (const id of c.ids) {
        const e = game.get(id)!;
        if (e.entity === 'unit' && (c.type === 'stop' || e.kind === 'trebuchet')) game.setOrder(e, { type: c.type === 'stop' ? 'idle' : c.type });
        else if (c.type === 'stop' && e.entity === 'building') e.attackTarget = null;
        else if (c.type === 'stop' && e.entity === 'resource') stopHerd(e);
      }
      return null;
    case 'delete': c.ids.forEach(id => game.deleteEntity(id, actor)); return null;
    case 'ungarrison': {
      if (c.unitId === undefined) { game.ungarrison(c.id); return null; }
      const host = game.get(c.id)!, unit = game.get(c.unitId);
      const occupants = host.entity === 'building' ? host.garrison : host.entity === 'unit' && isLandCarrier(host.kind) ? host.cargo : [];
      if (unit?.entity !== 'unit' || unit.owner !== actor || unit.hp <= 0 || unit.garrisonedIn !== host.id || !occupants.includes(unit.id)) return 'That unit is no longer garrisoned here.';
      return game.ungarrison(host.id, false, unit.id) ? null : 'There is no clear exit for that unit.';
    }
    case 'unloadUnit': return game.unloadUnit(c.id, c.unitId, c.point, c.queued, actor);
    case 'gate': game.toggleGate(c.id, actor); return null;
    case 'reseed': { const b = game.get(c.id)!; if (b.entity !== 'building' || !['farm', 'fishTrap'].includes(b.kind)) return 'Select a farm or fish trap.'; b.autoReseed = !b.autoReseed; return null; }
    case 'trade': return game.trade(c.resource, c.buy, actor);
    case 'tribute': return game.tribute(c.resource, c.amount, actor);
    case 'treason': return game.treason(c.id, actor);
    case 'resign': game.resign(actor); return null;
  }
}
