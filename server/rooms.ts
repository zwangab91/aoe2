import { randomBytes } from 'node:crypto';
import { Game } from '../src/game/engine';
import { applyCommand } from '../src/game/commands';
import { CIVILIZATIONS } from '../src/game/data';
import { GAME_MODES } from '../src/game/scenarios';
import { playerView } from '../src/network/view';
import { DEFAULT_ROOM_SETTINGS } from '../src/network/protocol';
import type { RoomInfo, RoomSeat, RoomSession, RoomSettings, ServerMessage } from '../src/network/protocol';
import type { Civilization, Owner } from '../src/game/types';

export class RoomError extends Error { constructor(message: string, readonly status = 400) { super(message); } }
export interface RoomStream { send(message: ServerMessage): void; close(): void; }
interface Seat extends RoomSeat { token: string; stream: RoomStream | null; results: Map<string, string | null>; rateTime: number; rateCount: number; }
export interface Room {
  code: string; seats: [Seat, Seat | null]; settings: RoomSettings; game: Game | null;
  manualPause: boolean; sequence: number; accumulator: number; lastTick: number; lastSend: number; lastActivity: number; finishedAt: number | null;
}
const names = (value: unknown) => {
  if (typeof value !== 'string') throw new RoomError('Enter a player name.');
  const result = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
  if (!result) throw new RoomError('Enter a player name.'); return result;
};
function civilization(value: unknown): Civilization {
  if (typeof value !== 'string' || !Object.hasOwn(CIVILIZATIONS, value)) throw new RoomError('Choose an available civilization.');
  return value as Civilization;
}
export function roomSettings(value: unknown): RoomSettings {
  const s = value as Partial<RoomSettings> | null;
  if (!s || typeof s !== 'object' || Array.isArray(s) || !['randomMap', 'deathMatch', 'regicide', 'suddenDeath'].includes(s.mode!) || !['arabia', 'blackForest', 'rivers', 'coastal', 'islands', 'nomad'].includes(s.map!) || !Number.isInteger(s.seed) || s.seed! < 1 || s.seed! > 999999 || !['conquest', 'standard'].includes(s.victory!) || ![50, 75, 100, 200].includes(s.populationLimit!)) throw new RoomError('Invalid match settings.');
  if (s.map === 'nomad' && s.mode !== 'randomMap') throw new RoomError('Nomad requires Random Map mode.');
  return { mode: s.mode!, map: s.map!, seed: s.seed!, victory: s.mode === 'regicide' || s.mode === 'suddenDeath' ? 'conquest' : s.victory!, populationLimit: s.populationLimit! };
}

/** A single authority advances each match. Clients submit bounded intents only. */
export class RoomService {
  readonly rooms = new Map<string, Room>();
  constructor(readonly clock: () => number = Date.now) {}
  private seat(owner: Owner, name: unknown, civ: unknown): Seat {
    return { owner, name: names(name), civilization: civilization(civ), token: randomBytes(24).toString('base64url'), ready: false, connected: false, stream: null, results: new Map(), rateTime: this.clock(), rateCount: 0 };
  }
  create(name: unknown, civ: unknown, settings: unknown = DEFAULT_ROOM_SETTINGS): RoomSession {
    this.sweep(); if (this.rooms.size >= 32) throw new RoomError('This server has reached its room limit. Try again later.', 503);
    const seat = this.seat(1, name, civ), config = roomSettings(settings), alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code: string; do { code = [...randomBytes(6)].map(n => alphabet[n % alphabet.length]).join(''); } while (this.rooms.has(code));
    const now = this.clock(); this.rooms.set(code, { code, seats: [seat, null], settings: config, game: null, manualPause: false, sequence: 0, accumulator: 0, lastTick: now, lastSend: now, lastActivity: now, finishedAt: null });
    return { code, token: seat.token, owner: 1 };
  }
  join(code: string, name: unknown, civ: unknown): RoomSession {
    const room = this.get(code); if (room.game || room.seats[1]) throw new RoomError('This room is full or its match has started.', 409);
    const seat = this.seat(2, name, civ); room.seats[1] = seat; room.seats[0].ready = false; room.lastActivity = this.clock(); this.broadcastRoom(room);
    return { code: room.code, token: seat.token, owner: 2 };
  }
  get(code: string): Room {
    const room = this.rooms.get(code.toUpperCase()); if (!room) throw new RoomError('Room not found or expired.', 404); return room;
  }
  authenticate(code: string, token: string): { room: Room; seat: Seat } {
    const room = this.get(code), seat = room.seats.find(s => s && s.token && s.token === token);
    if (!seat) throw new RoomError('This room session is no longer valid.', 401); return { room, seat };
  }
  info(room: Room): RoomInfo {
    const game = room.game, waitingFor = room.seats.filter((s): s is Seat => !!s && !s.connected).map(s => s.name);
    return { code: room.code, phase: !game ? 'lobby' : game.state.status === 'playing' ? 'playing' : 'finished',
      seats: room.seats.filter((s): s is Seat => !!s).map(({ owner, name, civilization, ready, connected }) => ({ owner, name, civilization, ready, connected })),
      settings: { ...room.settings }, paused: room.manualPause || waitingFor.length > 0, waitingFor,
      winner: !game || game.state.status === 'playing' ? null : game.state.status === 'victory' ? 1 : 2 };
  }
  connect(code: string, token: string, stream: RoomStream): () => void {
    const { room, seat } = this.authenticate(code, token), old = seat.stream;
    // Replacing a tab cannot let the old close event disconnect the new one.
    seat.stream = stream; seat.connected = true; room.lastActivity = this.clock(); room.lastTick = this.clock(); room.accumulator = 0;
    if (old) { old.send({ type: 'replaced', message: 'This player rejoined from another tab.' }); old.close(); }
    this.broadcastRoom(room); if (room.game) this.sendState(room);
    return () => { if (seat.stream !== stream) return; seat.stream = null; seat.connected = false; room.lastActivity = this.clock(); room.accumulator = 0; this.broadcastRoom(room); };
  }
  private broadcastRoom(room: Room) {
    const info = this.info(room); for (const seat of room.seats) seat?.stream?.send({ type: 'room', room: info, owner: seat.owner });
  }
  private sendState(room: Room) {
    if (!room.game) return; room.sequence++; room.lastSend = this.clock();
    for (const seat of room.seats) if (seat?.stream) seat.stream.send({ type: 'state', sequence: room.sequence, state: playerView(room.game.state, seat.owner) });
  }
  action(code: string, token: string, value: unknown): string | null {
    const { room, seat } = this.authenticate(code, token), c = value as Record<string, any> | null;
    if (!c || typeof c !== 'object' || Array.isArray(c)) throw new RoomError('Invalid room action.');
    const now = this.clock(); if (now - seat.rateTime >= 1000) { seat.rateCount = 0; seat.rateTime = now; }
    if (++seat.rateCount > 30) throw new RoomError('Too many commands. Try again in a moment.', 429);
    room.lastActivity = now;
    if (c.type === 'leave') { this.leave(room, seat); return null; }
    if (c.type === 'command') {
      if (typeof c.id !== 'string' || !/^[\w-]{1,64}$/.test(c.id)) throw new RoomError('Invalid command identifier.');
      if (seat.results.has(c.id)) return seat.results.get(c.id)!;
      if (!room.game || room.game.state.status !== 'playing') throw new RoomError('There is no active match.', 409);
      if (!seat.connected) throw new RoomError('Reconnect before giving orders.', 409);
      if (this.info(room).paused && c.command?.type !== 'resign') throw new RoomError('The match is paused.', 409);
      const result = applyCommand(room.game, seat.owner, c.command); seat.results.set(c.id, result);
      while (seat.results.size > 256) seat.results.delete(seat.results.keys().next().value!);
      this.finishIfNeeded(room); this.sendState(room); return result;
    }
    if (c.type === 'pause') {
      if (!room.game || room.game.state.status !== 'playing' || !seat.connected || typeof c.paused !== 'boolean') throw new RoomError('Cannot change pause now.', 409);
      room.manualPause = c.paused; room.accumulator = 0; room.lastTick = now; this.broadcastRoom(room); this.sendState(room); return null;
    }
    if (room.game) throw new RoomError('Match settings are locked after starting.', 409);
    if (c.type === 'ready') {
      if (typeof c.ready !== 'boolean' || !seat.connected) throw new RoomError('Connect before marking ready.'); seat.ready = c.ready;
    } else if (c.type === 'civilization') {
      seat.civilization = civilization(c.civilization); room.seats.forEach(s => { if (s) s.ready = false; });
    } else if (c.type === 'settings') {
      if (seat.owner !== 1) throw new RoomError('Only the host can change match settings.', 403);
      room.settings = roomSettings(c.settings); room.seats.forEach(s => { if (s) s.ready = false; });
    } else if (c.type === 'start') {
      if (seat.owner !== 1) throw new RoomError('Only the host can start the match.', 403);
      if (!room.seats[1] || room.seats.some(s => !s?.ready || !s.connected)) throw new RoomError('Both players must be connected and ready.', 409);
      room.game = new Game(room.settings.seed, 'standard', { ...room.settings, start: 'standard', scenario: null, civilization: room.seats[0].civilization, enemyCivilization: room.seats[1].civilization });
      room.game.aiEnabled = false; room.game.notify(GAME_MODES[room.settings.mode].description, 'info', undefined, 2);
      room.accumulator = 0; room.lastTick = now; room.manualPause = false;
    } else throw new RoomError('Unknown room action.');
    this.broadcastRoom(room); if (room.game) this.sendState(room); return null;
  }
  private finishIfNeeded(room: Room) {
    if (room.game && room.game.state.status !== 'playing' && room.finishedAt === null) { room.finishedAt = this.clock(); this.broadcastRoom(room); }
  }
  private leave(room: Room, seat: Seat) {
    if (!room.game && seat.owner === 1) { this.closeRoom(room, 'The host closed this room.'); return; }
    if (room.game?.state.status === 'playing') { room.game.resign(seat.owner); this.finishIfNeeded(room); this.sendState(room); }
    const stream = seat.stream; seat.stream = null; seat.connected = false; seat.token = ''; stream?.close();
    if (!room.game && seat.owner === 2) { room.seats[1] = null; room.seats[0].ready = false; }
    this.broadcastRoom(room);
  }
  private closeRoom(room: Room, message: string) {
    this.rooms.delete(room.code);
    for (const seat of room.seats) if (seat?.stream) { const stream = seat.stream; seat.stream = null; seat.connected = false; stream.send({ type: 'closed', message }); stream.close(); }
  }
  advance(now = this.clock()) {
    for (const room of this.rooms.values()) {
      const elapsed = Math.max(0, Math.min(.25, (now - room.lastTick) / 1000)); room.lastTick = now;
      if (!room.game || room.game.state.status !== 'playing' || this.info(room).paused) { room.accumulator = 0; continue; }
      room.accumulator += elapsed * 1.7;
      while (room.accumulator + 1e-9 >= .05) { room.game.tick(.05); room.accumulator -= .05; }
      this.finishIfNeeded(room);
      // A finished room is no longer advanced: its last snapshot cannot wait
      // for the next periodic broadcast, even if the previous one was recent.
      if (room.game.state.status !== 'playing' || now - room.lastSend >= 100) this.sendState(room);
    }
    this.sweep();
  }
  sweep() {
    const now = this.clock();
    for (const room of this.rooms.values()) if ((!room.seats.some(s => s?.connected) && now - room.lastActivity >= 600000) || room.finishedAt !== null && now - room.finishedAt >= 600000) this.closeRoom(room, 'This inactive room has expired.');
  }
  close() { for (const room of this.rooms.values()) this.closeRoom(room, 'The game server is restarting.'); }
}
