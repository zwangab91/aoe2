import type { GameCommand } from '../game/commands';
import type { Civilization, GameMode, GameState, MapKind, Owner } from '../game/types';

export interface RoomSettings {
  mode: Exclude<GameMode, 'campaign'>; map: MapKind; seed: number;
  victory: 'conquest' | 'standard'; populationLimit: 50 | 75 | 100 | 200;
}
export const DEFAULT_ROOM_SETTINGS: RoomSettings = { mode: 'randomMap', map: 'arabia', seed: 803, victory: 'conquest', populationLimit: 200 };
export interface RoomSeat { owner: Owner; name: string; civilization: Civilization; ready: boolean; connected: boolean; }
export interface RoomInfo {
  code: string; phase: 'lobby' | 'playing' | 'finished'; seats: RoomSeat[];
  settings: RoomSettings; paused: boolean; waitingFor: string[]; winner: Owner | null;
}
export interface RoomSession { code: string; token: string; owner: Owner; }
export type RoomAction =
  | { type: 'settings'; settings: RoomSettings }
  | { type: 'civilization'; civilization: Civilization }
  | { type: 'ready'; ready: boolean }
  | { type: 'start' | 'leave' }
  | { type: 'pause'; paused: boolean }
  | { type: 'command'; command: GameCommand; id: string };
export type ServerMessage =
  | { type: 'room'; room: RoomInfo; owner: Owner }
  | { type: 'state'; state: GameState; sequence: number }
  | { type: 'replaced' | 'closed'; message: string };
