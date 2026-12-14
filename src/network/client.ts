import { Game } from '../game/engine';
import type { GameCommand } from '../game/commands';
import type { Civilization, GameState, Point } from '../game/types';
import type { RoomAction, RoomInfo, RoomSession, ServerMessage } from './protocol';

const SESSION_KEY = 'crown-and-conquest:room:v1';
export type Connection = 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'replaced';
export function savedRoom(): RoomSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
    return s && /^[A-Z2-9]{6}$/.test(s.code) && /^[\w-]{32}$/.test(s.token) && [1, 2].includes(s.owner) ? s : null;
  } catch { return null; }
}
interface Hooks { room(): void; state(game: Game, first: boolean): void; connection(message?: string): void; }

/** This game is a display projection. Only the server advances the simulation. */
export class RoomClient {
  session: RoomSession | null = null;
  room: RoomInfo | null = null;
  connection: Connection = 'closed';
  game: Game | null = null;
  private abort: AbortController | null = null;
  private epoch = 0;
  private sequence = -1;
  private pending: Promise<unknown> = Promise.resolve();
  private motion = new Map<number, { from: Point; to: Point }>();
  private receivedAt = 0;
  private effectLives: number[] = [];
  private projectileTimes: number[] = [];
  constructor(private hooks: Hooks) {}

  private async request(path: string, body: unknown, session?: RoomSession) {
    const response = await fetch(new URL(`api/${path}`, document.baseURI), {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.token}` } : {}) },
      body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
    });
    const result = await response.json().catch(() => { throw Error('This address does not have a multiplayer server. Use the game server to create or join rooms.'); });
    if (!response.ok) throw Error(result.error || 'The server could not complete that request.');
    return result;
  }
  async create(name: string, civilization: Civilization) {
    const { session } = await this.request('rooms', { name, civilization }); this.attach(session);
  }
  async join(code: string, name: string, civilization: Civilization) {
    if (!/^[a-z2-9]{6}$/i.test(code.trim())) throw Error('Enter the six-character room code.');
    const { session } = await this.request(`rooms/${code.trim().toUpperCase()}/join`, { name, civilization }); this.attach(session);
  }
  attach(session: RoomSession) {
    this.detach(false); this.session = session;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* Rejoining is optional when storage is disabled. */ }
    this.connection = 'connecting'; this.hooks.connection(); void this.listen(this.epoch);
  }
  private async listen(epoch: number) {
    while (epoch === this.epoch && this.session) {
      const session = this.session; this.abort = new AbortController(); const controller = this.abort;
      let watchdog = window.setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(new URL(`api/rooms/${session.code}/stream`, document.baseURI), { headers: { Authorization: `Bearer ${session.token}` }, signal: this.abort.signal });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          if ([401, 404].includes(response.status)) { this.connection = 'closed'; try { sessionStorage.removeItem(SESSION_KEY); } catch {} this.hooks.connection(result.error || 'This room has expired.'); return; }
          throw Error(result.error || 'Connection interrupted.');
        }
        if (!response.body) throw Error('Streaming is unavailable in this browser.');
        const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = '';
        while (epoch === this.epoch) {
          const { value, done } = await reader.read(); if (done) break;
          clearTimeout(watchdog); watchdog = window.setTimeout(() => controller.abort(), 35000);
          buffer += decoder.decode(value, { stream: true });
          let end: number;
          while ((end = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, end); buffer = buffer.slice(end + 1); if (!line.trim()) continue;
            const message = JSON.parse(line) as ServerMessage;
            if (epoch !== this.epoch) return;
            if (message.type === 'replaced' || message.type === 'closed') {
              if (message.type === 'closed') try { sessionStorage.removeItem(SESSION_KEY); } catch {}
              this.connection = message.type; this.hooks.connection(message.message); this.abort.abort(); return;
            }
            if (message.type === 'room') {
              this.room = message.room; this.session!.owner = message.owner;
              const changed = this.connection !== 'connected'; this.connection = 'connected';
              this.hooks.room(); if (changed) this.hooks.connection();
            } else if (message.type === 'state' && message.sequence > this.sequence) {
              this.sequence = message.sequence; this.receive(message.state);
            }
          }
          if (buffer.length > 4_000_000) throw Error('Invalid game stream.');
        }
      } catch { /* The same authenticated seat can reconnect without resetting the match. */ }
      finally { clearTimeout(watchdog); }
      if (epoch !== this.epoch) return;
      this.connection = 'reconnecting'; this.hooks.connection();
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  }
  private receive(state: GameState) {
    const first = !this.game;
    if (!this.game) { this.game = new Game(); this.game.aiEnabled = false; }
    const old = new Map(this.game.state.units.map(u => [u.id, u])); this.motion.clear();
    state.units = state.units.map(next => {
      const unit = old.get(next.id); if (!unit || first) return next;
      const from = { x: unit.x, y: unit.y }, to = { x: next.x, y: next.y };
      // Snapshots replace state: omitted optional fields have been cleared by
      // the authority (for example a completed Town Bell work bookmark).
      for (const key of Object.keys(unit)) if (!Object.hasOwn(next, key)) Reflect.deleteProperty(unit, key);
      Object.assign(unit, next);
      if (!this.room?.paused && !unit.garrisonedIn && Math.hypot(from.x - to.x, from.y - to.y) < 3) { Object.assign(unit, from); this.motion.set(unit.id, { from, to }); }
      return unit;
    });
    this.game.state = state; this.game.rebuildGrid(); this.receivedAt = performance.now();
    this.effectLives = state.effects.map(e => e.life); this.projectileTimes = state.projectiles.map(p => p.elapsed);
    this.hooks.state(this.game, first);
  }
  frame(now: number) {
    if (!this.game) return;
    const fraction = Math.min(1, Math.max(0, (now - this.receivedAt) / 100));
    for (const unit of this.game.state.units) {
      const m = this.motion.get(unit.id); if (m) { unit.x = m.from.x + (m.to.x - m.from.x) * fraction; unit.y = m.from.y + (m.to.y - m.from.y) * fraction; }
    }
    const elapsed = this.connection === 'connected' && !this.room?.paused && this.game.state.status === 'playing' ? fraction * .17 : 0;
    this.game.state.effects.forEach((e, i) => { e.life = Math.max(0, this.effectLives[i] - elapsed); });
    this.game.state.projectiles.forEach((p, i) => { p.elapsed = this.projectileTimes[i] + elapsed; });
  }
  async action(action: RoomAction) {
    if (!this.session || this.connection !== 'connected') throw Error('Reconnect to the room before giving orders.');
    return (await this.request(`rooms/${this.session.code}/action`, action, this.session)).error as string | null;
  }
  command(command: GameCommand): Promise<string | null> {
    if (this.connection !== 'connected') return Promise.resolve('Connection interrupted. Orders are disabled until you reconnect.');
    // getRandomValues also works on local-network HTTP, where randomUUID is unavailable.
    const epoch = this.epoch, action: RoomAction = { type: 'command', command, id: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('') };
    const result = this.pending.then(async () => {
      if (epoch !== this.epoch) return 'This room has closed.';
      try { return await this.action(action); }
      catch (error) {
        // A lost acknowledgement must never charge or execute a command twice.
        if ((error instanceof TypeError || error instanceof DOMException && error.name === 'TimeoutError') && this.connection === 'connected' && epoch === this.epoch) {
          try { return await this.action(action); } catch (retry) { error = retry; }
        }
        return error instanceof Error ? error.message : 'The order could not be sent.';
      }
    });
    this.pending = result; return result;
  }
  async leave() {
    if (this.session) await this.request(`rooms/${this.session.code}/action`, { type: 'leave' }, this.session);
    this.detach(true);
  }
  detach(forget: boolean) {
    this.epoch++; this.abort?.abort(); this.abort = null; this.session = null; this.room = null; this.game = null;
    this.connection = 'closed'; this.sequence = -1; this.pending = Promise.resolve(); this.motion.clear();
    if (forget) try { sessionStorage.removeItem(SESSION_KEY); } catch {}
  }
}
