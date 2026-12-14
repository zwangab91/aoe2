import { buildingStats, relicGoldRate, standardVictoryDuration, unitStats } from '../game/rules';
import { buildingMemories, entityVisible, fogFor, pointVisible } from '../game/visibility';
import { intelligenceView } from '../game/intelligence';
import type { CombatDisplay, GameState, Owner, Player } from '../game/types';

const stock = () => ({ food: 0, wood: 0, gold: 0, stone: 0 });
const display = (s: CombatDisplay): CombatDisplay => ({ attack: s.attack, armor: s.armor, pierceArmor: s.pierceArmor, range: s.range });

/** Read-only network projection. Local controls always address self as owner 1. */
export function playerView(state: GameState, viewer: Owner): GameState {
  const opponent: Owner = viewer === 1 ? 2 : 1;
  const owner = (o: Owner): Owner => o === viewer ? 1 : 2;
  const visibleUnits = state.units.filter(u => u.owner === viewer || !u.garrisonedIn && entityVisible(state, u, viewer));
  const visibleBuildings = state.buildings.filter(b => entityVisible(state, b, viewer));
  const heldRelics = new Set([...visibleUnits.filter(u => u.owner === viewer).flatMap(u => u.relicId ? [u.relicId] : []), ...visibleBuildings.filter(b => b.owner === viewer).flatMap(b => b.relics)]);
  const visibleNodes = state.nodes.filter(n => entityVisible(state, n, viewer) || heldRelics.has(n.id));
  const visibleIds = new Set([...visibleUnits, ...visibleBuildings, ...visibleNodes].map(e => e.id));
  // Visible tower/wall appearances disclose their actual tier; unrelated research is withheld.
  const enemyBuildings = visibleBuildings.filter(b => b.owner !== viewer);
  const visibleTechs = state.players[opponent].techs.filter(t => ['guardTower', 'keep'].includes(t) ? enemyBuildings.some(b => b.kind === 'tower') : t === 'fortifiedWall' && enemyBuildings.some(b => ['wall', 'gate'].includes(b.kind)));
  const enemy: Player = { ...state.players[opponent], resources: stock(), gathered: stock(), research: [], techs: visibleTechs, kills: 0, lost: 0, treasonUntil:0, nomadOpening:undefined, nomadsHousing:undefined };
  const units = visibleUnits.map(u => {
    const local = u.owner === viewer;
    const shown = { ...u, owner: owner(u.owner), cargo: local ? u.cargo : [], observedCombat: local ? undefined : display(unitStats(u.kind, state.players[u.owner], u)) };
    if (!local) {
      delete shown.charge;
      delete shown.shelter;
      delete shown.autoCombat;
      const next = u.path[0], length = next ? Math.hypot(next.x - u.x, next.y - u.y) : 0;
      // Retain only the visible movement heading, not the enemy's route or destination.
      shown.path = length ? [{ x: u.x + (next.x - u.x) / length * Math.min(length, .1), y: u.y + (next.y - u.y) / length * Math.min(length, .1) }] : [];
      shown.orders = []; shown.anchor = { x: u.x, y: u.y }; shown.attackWindup = null;
      shown.order = 'target' in u.order && visibleIds.has(u.order.target) ? u.order.type === 'return' ? { type: 'return', target: u.order.target, resume: 0 } : { type: u.order.type, target: u.order.target } : { type: 'idle' };
    }
    return shown;
  });
  const buildings = visibleBuildings.map(b => ({ ...b, owner: owner(b.owner),
    ...(b.owner === viewer ? {} : { queue: [], paidCost: undefined, bellRinging: undefined, rally: null, rallyTarget: null, attackTarget: null, garrison: [], relics: [], observedCombat: display(buildingStats(b.kind, state.players[b.owner])) }),
  }));
  const view: GameState = { ...state, units, buildings,
    observedIntelligence: intelligenceView(state, viewer),
    observedVictoryDuration: Object.values(state.victoryTimers).some(t => t.wonder > 0 || t.relic > 0) ? standardVictoryDuration(state) : undefined,
    observedRelicGoldRate: state.buildings.some(b => b.owner === viewer && b.hp > 0 && b.progress === 1 && b.relics.length) ? relicGoldRate(state, viewer) : undefined,
    nodes: visibleNodes.map(n => { const shown = { ...n, owner: n.owner ? owner(n.owner) : n.owner, ...(n.owner === viewer ? {} : { destination: null, target: null, herdQueue: undefined }) }; delete shown.deer; delete shown.animalRoute; return shown; }),
    fog: fogFor(state, viewer), rememberedBuildings: buildingMemories(state, viewer).map(m => ({ ...m, owner: owner(m.owner) })),
    opponentView: { fog: new Array(state.size * state.size).fill(0), buildings: [] },
    players: { 1: state.players[viewer], 2: enemy },
    options: { ...state.options, civilization: state.players[viewer].civilization, enemyCivilization: state.players[opponent].civilization },
    events: state.events.filter(e => (e.owner ?? 1) === viewer).map(e => ({ id: e.id, time: e.time, text: e.text, type: e.type, owner: 1, ...(e.x === undefined ? {} : { x: e.x, y: e.y }) })),
    effects: state.effects.filter(e => pointVisible(state, e, viewer) && (e.tx === undefined || pointVisible(state, { x: e.tx, y: e.ty! }, viewer))).map(e => ({ ...e, owner: e.owner ? owner(e.owner) : undefined })),
    // Enemy flights crossing a hidden endpoint are omitted rather than disclosing its coordinates.
    projectiles: state.projectiles.filter(p => p.owner === viewer || pointVisible(state, p, viewer) && pointVisible(state, { x: p.tx, y: p.ty }, viewer)).map(p => ({ ...p, owner: owner(p.owner) })),
    status: viewer === 1 || state.status === 'playing' ? state.status : state.status === 'victory' ? 'defeat' : 'victory',
    victoryTimers: { 1: state.victoryTimers[viewer], 2: state.victoryTimers[opponent] },
    ai: { nextThink: 1e12, nextRaid: 1e12, raids: 0, scout: null }, randomState: 0,
  };
  // A view must never share writable unit, queue, resource or fog arrays with authority.
  return structuredClone(view);
}
